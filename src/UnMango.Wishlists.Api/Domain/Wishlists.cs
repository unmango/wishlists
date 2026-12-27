using System.Text.Json.Serialization;
using JasperFx.Events;

namespace UnMango.Wishlists.Api.Domain;

/// <param name="Name">Not a title: the view leaves a new wishlist untitled, whatever name this holds.</param>
public sealed record WishlistCreated(Guid WishlistId, Guid OwnerId, string Name, Guid PurchasesId);

/// <summary>The owner gave their wishlist a title.</summary>
public sealed record WishlistRenamed(string Name);

public sealed record WishlistTitleCleared;

/// <summary>The owner picked a wishlist theme for gift-givers to see, or cleared it with null.</summary>
/// <param name="ThemeId">Any well-formed id. The app shows each viewer's own appearance for an id it doesn't know.</param>
public sealed record WishlistThemeChosen(string? ThemeId);

/// <param name="Position">
/// The item's place in the order, counting every stored item (removed ones too) from 0 at the top.
/// Items that older releases stored have none, and applying them puts them at the bottom, so old wishlists keep oldest-first.
/// </param>
/// <param name="Quantity">How many copies the owner wants. Items that older releases stored have none, so they want one.</param>
/// <param name="OpenEnded">Gift-givers may take any number of copies, and the item ignores its quantity. Items that older releases stored have none.</param>
public sealed record ItemAdded(
	Guid ItemId,
	string Name,
	string? Link,
	decimal? Price,
	string? Notes,
	bool ReallyWant,
	int? Position = null,
	int Quantity = 1,
	bool GoodForGroupGift = false,
	bool OpenEnded = false);

public sealed record ItemEdited(
	Guid ItemId,
	string Name,
	string? Link,
	decimal? Price,
	string? Notes,
	bool ReallyWant,
	int Quantity = 1,
	bool GoodForGroupGift = false,
	bool OpenEnded = false);

public sealed record ItemRemoved(Guid ItemId);

/// <summary>
/// The owner rearranged their current items, top first. Applying it is part of the stored contract: it ignores ids that
/// aren't current items, puts current items it leaves out on top in their order, and keeps removed items in their slots.
/// </summary>
public sealed record ItemsReordered(IReadOnlyList<Guid> ItemIds);

/// <summary>A thumbnail found on the page at <paramref name="Link" />, recorded in the background after the item was saved.</summary>
public sealed record ItemThumbnailFound(Guid ItemId, string Link, string ImageUrl);

public sealed record WishlistItem(
	Guid Id,
	string Name,
	string? Link,
	decimal? Price,
	string? Notes,
	bool ReallyWant,
	bool Removed = false,
	string? ThumbnailUrl = null,
	int Quantity = 1,
	bool GoodForGroupGift = false,
	bool OpenEnded = false)
{
	/// <summary>When the item was added: the timestamp Marten stored with its event, so items from before this field have one too.</summary>
	public DateTimeOffset AddedAt { get; init; }

	public static WishlistItem From(ItemAdded e, DateTimeOffset addedAt) => new(e.ItemId, e.Name, e.Link, e.Price, e.Notes, e.ReallyWant) {
		AddedAt = addedAt,
		Quantity = e.Quantity,
		GoodForGroupGift = e.GoodForGroupGift,
		OpenEnded = e.OpenEnded,
	};

	public WishlistItem Apply(ItemEdited e) => this with {
		Name = e.Name,
		Link = e.Link,
		Price = e.Price,
		Notes = e.Notes,
		ReallyWant = e.ReallyWant,
		Quantity = e.Quantity,
		GoodForGroupGift = e.GoodForGroupGift,
		OpenEnded = e.OpenEnded,
		// The thumbnail belongs to the link: a new or cleared link takes it away.
		ThumbnailUrl = Link == e.Link ? ThumbnailUrl : null,
	};

	// A lookup the daemon finishes after an edit to the link holds a link the item no longer has.
	public WishlistItem Apply(ItemThumbnailFound e) => Link == e.Link ? this with { ThumbnailUrl = e.ImageUrl } : this;
}

public sealed record WishlistView(
	Guid Id,
	Guid OwnerId,
	string? Title,
	Guid PurchasesId,
	IReadOnlyList<WishlistItem> Items,
	string? ThemeId = null)
{
	// The view keeps removed items so a gift-giver who already bought one can still see it.
	[JsonIgnore]
	public IEnumerable<WishlistItem> CurrentItems => Items.Where(x => !x.Removed);

	public WishlistItem? FindCurrent(Guid itemId) => CurrentItems.FirstOrDefault(x => x.Id == itemId);

	/// <summary>Finds an item even if the owner removed it.</summary>
	public WishlistItem? Find(Guid itemId) => Items.FirstOrDefault(x => x.Id == itemId);

	public static WishlistView Create(WishlistCreated e) =>
		new(e.WishlistId, e.OwnerId, null, e.PurchasesId, []);

	public WishlistView Apply(WishlistRenamed e) => this with { Title = e.Name };

	public WishlistView Apply(WishlistTitleCleared _) => this with { Title = null };

	public WishlistView Apply(WishlistThemeChosen e) => this with { ThemeId = e.ThemeId };

	public WishlistView Apply(IEvent<ItemAdded> e) {
		var item = WishlistItem.From(e.Data, e.Timestamp);
		var index = Math.Clamp(e.Data.Position ?? Items.Count, 0, Items.Count);
		return this with { Items = [..Items.Take(index), item, ..Items.Skip(index)] };
	}

	/// <summary>
	/// The event that puts current items in the order of <paramref name="itemIds" />. It drops ids that aren't current items and
	/// puts current items left out on top in their order: most likely the owner added them on another phone mid-reorder.
	/// </summary>
	public ItemsReordered Reorder(IEnumerable<Guid> itemIds) {
		var current = CurrentItems.Select(x => x.Id).ToList();
		var listed = itemIds.Distinct().Where(current.Contains).ToList();
		return new ItemsReordered([..current.Except(listed), ..listed]);
	}

	// Removed items keep their slots, so a gift-giver still sees them in their old places; current items fill the rest in the new order.
	public WishlistView Apply(ItemsReordered e) {
		var byId = CurrentItems.ToDictionary(x => x.Id);
		var slots = Items.Index().Where(x => !x.Item.Removed).Select(x => x.Index);
		var placed = slots.Zip(Reorder(e.ItemIds).ItemIds, (slot, id) => (slot, item: byId[id]))
			.ToDictionary(x => x.slot, x => x.item);
		return this with { Items = Items.Select((x, i) => placed.GetValueOrDefault(i, x)).ToList() };
	}

	public WishlistView Apply(ItemEdited e) => Map(e.ItemId, x => x.Apply(e));

	public WishlistView Apply(ItemThumbnailFound e) => Map(e.ItemId, x => x.Apply(e));

	public WishlistView Apply(ItemRemoved e) => Map(e.ItemId, x => x with { Removed = true });

	private WishlistView Map(Guid itemId, Func<WishlistItem, WishlistItem> change) =>
		this with { Items = Items.Select(x => x.Id == itemId ? change(x) : x).ToList() };
}
