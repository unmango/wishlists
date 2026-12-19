using JasperFx.Events;
using JasperFx.Events.Daemon;
using JasperFx.Events.Projections;
using Marten;
using Marten.Subscriptions;
using UnMango.Wishlists.Api.Domain;

namespace UnMango.Wishlists.Api.Thumbnails;

/// <summary>
/// Looks for a thumbnail whenever an item or write-in gets a new link, in the background on the async daemon.
/// It reads from the first event, so it back-fills items saved before the thumbnails feature.
/// One attempt per link: it neither records nor retries misses.
/// </summary>
public sealed class ThumbnailSubscription : SubscriptionBase
{
	private readonly ThumbnailClient _client;
	private readonly ILogger<ThumbnailSubscription> _logger;

	public ThumbnailSubscription(ThumbnailClient client, ILogger<ThumbnailSubscription> logger) {
		_client = client;
		_logger = logger;
		IncludeType<ItemAdded>();
		IncludeType<ItemEdited>();
		IncludeType<WriteInAdded>();
		IncludeType<WriteInEdited>();
	}

	public override async Task<IChangeListener> ProcessEventsAsync(
		EventRange page,
		ISubscriptionController controller,
		IDocumentOperations operations,
		CancellationToken cancellationToken
	) {
		foreach (var e in page.Events) {
			var (itemId, link) = e.Data switch {
				ItemAdded x => (x.ItemId, x.Link),
				ItemEdited x => (x.ItemId, x.Link),
				WriteInAdded x => (x.ItemId, x.Link),
				WriteInEdited x => (x.ItemId, x.Link),
				_ => (Guid.Empty, null),
			};

			if (link is null) continue;
			// An edit that keeps the same link keeps the thumbnail, so it doesn't look again.
			if (e.Data is ItemEdited or WriteInEdited
			    && (await ItemAsync(operations, e, itemId, e.Version - 1, cancellationToken))?.Link == link) continue;

			// Skip links the item no longer has, and items that already have a thumbnail.
			var item = await ItemAsync(operations, e, itemId, 0, cancellationToken);
			if (item is null || item.Link != link || item.ThumbnailUrl is not null) continue;

			Uri? image;
			try {
				image = await _client.FindAsync(link, cancellationToken);
			} catch (Exception ex) when (ex is not OperationCanceledException) {
				// A surprise in one page mustn't pause the subscription and hold up every later lookup.
				_logger.LogWarning(ex, "Thumbnail lookup failed for item {ItemId}", itemId);
				continue;
			}

			_logger.LogInformation("Thumbnail lookup for item {ItemId}: {Result}", itemId, image is null ? "none" : "found");
			if (image is null) continue;

			// Appended in its own session, not through `operations`, so the inline views see it.
			// If something stops the daemon before it saves its progress, the next run sees the thumbnail and skips the item.
			try {
				await using var session = operations.DocumentStore.LightweightSession();
				session.Events.Append(e.StreamId, e.Data is WriteInAdded or WriteInEdited
					? new WriteInThumbnailFound(itemId, link, image.AbsoluteUri)
					: new ItemThumbnailFound(itemId, link, image.AbsoluteUri));
				await session.SaveChangesAsync(cancellationToken);
			} catch (Exception ex) when (ex is not OperationCanceledException) {
				// Most likely a concurrent write to the same stream. Losing one thumbnail beats holding up every later lookup.
				_logger.LogWarning(ex, "Couldn't record the thumbnail for item {ItemId}", itemId);
			}
		}

		return NullChangeListener.Instance;
	}

	/// <summary>
	/// The current item or write-in <paramref name="itemId" /> in the event's stream as of <paramref name="version" />,
	/// or the latest version with 0.
	/// </summary>
	private static async Task<WishlistItem?> ItemAsync(
		IDocumentOperations operations,
		IEvent e,
		Guid itemId,
		long version,
		CancellationToken cancellationToken
	) => e.Data is WriteInAdded or WriteInEdited
		? (await operations.Events.AggregateStreamAsync<PurchasesView>(e.StreamId, version, token: cancellationToken))
			?.FindWriteIn(itemId)?.Item is { Removed: false } writeIn ? writeIn : null
		: (await operations.Events.AggregateStreamAsync<WishlistView>(e.StreamId, version, token: cancellationToken))
			?.FindCurrent(itemId);
}
