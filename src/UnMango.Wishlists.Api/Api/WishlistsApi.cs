using System.Security.Claims;
using System.Text.RegularExpressions;
using Marten;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using UnMango.Wishlists.Api.Auth;
using UnMango.Wishlists.Api.Domain;
using UnMango.Wishlists.Api.Thumbnails;

namespace UnMango.Wishlists.Api.Api;

internal static partial class WishlistsApi
{
	private const int MaxNameLength = 200;
	private const int MaxTitleLength = 60;
	private const int MaxNotesLength = 2000;
	private const int MaxLinkLength = 2000;
	private const int MaxImportItems = 200;
	private const int MaxReorderItems = 1000;
	private const int MaxQuantity = 99;
	private const int MaxDisplayNameLength = 40;
	private const int MaxBuyingNoteLength = 200;

	private const string ThemeIdRule = "Theme id must be 1-40 lower-case letters, digits or dashes, starting with a letter.";

	[GeneratedRegex("^[a-z][a-z0-9-]{0,39}\\z")]
	private static partial Regex ThemeIdPattern();

	extension(IEndpointRouteBuilder endpoints)
	{
		public void MapWishlistsApi() {
			// The outage page needs it before anyone signs in.
			endpoints.MapGet("/status-page", (IConfiguration configuration) => TypedResults.Ok(StatusPage.From(
				configuration["StatusPage:Url"],
				configuration["StatusPage:EndpointKey"]))).AllowAnonymous();

			// The rollout tracker reads this cross-origin.
			endpoints.MapGet("/version", (HttpResponse response) => {
				response.Headers.AccessControlAllowOrigin = "*";
				return TypedResults.Ok(AppVersion.Current);
			}).AllowAnonymous();

			endpoints.MapGet("/me", async Task<Results<Ok<Me>, UnauthorizedHttpResult>> (
				ClaimsPrincipal user,
				[FromServices] IQuerySession session,
				CancellationToken cancellationToken
			) => {
				var memberId = user.MemberId;
				var member = await session.LoadAsync<MemberView>(memberId, cancellationToken);
				return await MeAsync(session, member, cancellationToken) is { } me ? TypedResults.Ok(me) : TypedResults.Unauthorized();
			});

			endpoints.MapPut("/me/appearance", async Task<Results<Ok<Me>, UnauthorizedHttpResult, ValidationProblem>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromBody] Appearance req,
				CancellationToken cancellationToken
			) => {
				var errors = new Dictionary<string, string[]>();
				if (!ThemeIdPattern().IsMatch(req.ThemeId ?? "")) {
					errors["themeId"] = [ThemeIdRule];
				}
				if (req.Mode is not ("phone" or "light" or "dark")) errors["mode"] = ["Mode must be phone, light or dark."];
				if (errors.Count > 0) return TypedResults.ValidationProblem(errors);

				var stream = await session.Events.FetchForWriting<MemberView>(user.MemberId, cancellationToken);
				var chosen = new AppearanceChosen(req.ThemeId!, req.Mode);
				stream.AppendOne(chosen);
				await session.SaveChangesAsync(cancellationToken);
				var member = stream.Aggregate?.Apply(chosen);
				return await MeAsync(session, member, cancellationToken) is { } me ? TypedResults.Ok(me) : TypedResults.Unauthorized();
			});

			endpoints.MapPut("/me/display-name", async Task<Results<Ok<Me>, UnauthorizedHttpResult, ValidationProblem>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromBody] ChooseDisplayName req,
				CancellationToken cancellationToken
			) => {
				// Other members may share the name: the app warns about that, the API allows it.
				var name = req.Name?.Trim();
				if (name is { Length: 0 or > MaxDisplayNameLength }) {
					return TypedResults.ValidationProblem(new Dictionary<string, string[]> {
						["name"] = [$"Your display name needs 1 to {MaxDisplayNameLength} characters."],
					});
				}

				var stream = await session.Events.FetchForWriting<MemberView>(user.MemberId, cancellationToken);
				var chosen = new DisplayNameChosen(name);
				stream.AppendOne(chosen);
				await session.SaveChangesAsync(cancellationToken);
				var member = stream.Aggregate?.Apply(chosen);
				return await MeAsync(session, member, cancellationToken) is { } me ? TypedResults.Ok(me) : TypedResults.Unauthorized();
			});

			endpoints.MapPut("/me/surprise-me", async Task<Results<Ok<Me>, UnauthorizedHttpResult>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromBody] ChooseSurpriseMe req,
				CancellationToken cancellationToken
			) => {
				var stream = await session.Events.FetchForWriting<MemberView>(user.MemberId, cancellationToken);
				var chosen = new SurpriseMeChosen(req.On);
				stream.AppendOne(chosen);
				await session.SaveChangesAsync(cancellationToken);
				var member = stream.Aggregate?.Apply(chosen);
				return await MeAsync(session, member, cancellationToken) is { } me ? TypedResults.Ok(me) : TypedResults.Unauthorized();
			});

			endpoints.MapGet("/members", async Task<Ok<IReadOnlyList<Member>>> (
				[FromServices] IQuerySession session,
				CancellationToken cancellationToken
			) => {
				var members = await session.Query<MemberView>().ToListAsync(cancellationToken);
				var wishlists = await session.Query<WishlistView>().ToListAsync(cancellationToken);
				var wishlistByOwner = wishlists.ToDictionary(x => x.OwnerId);

				IReadOnlyList<Member> result = members
					.Where(x => wishlistByOwner.ContainsKey(x.Id))
					.OrderBy(x => x.DisplayName)
					.Select(x => {
						var wishlist = wishlistByOwner[x.Id];
						var items = wishlist.CurrentItems.ToList();
						return new Member(
							x.Id, x.DisplayName, x.AvatarUrl, wishlist.Id, items.Count, items.Count(i => i.ReallyWant), wishlist.Title,
							wishlist.ThemeId);
					})
					.ToList();

				return TypedResults.Ok(result);
			});

			endpoints.MapGet("/purchases/mine", async Task<Ok<IReadOnlyList<MyPurchase>>> (
				ClaimsPrincipal user,
				[FromServices] IQuerySession session,
				CancellationToken cancellationToken
			) => {
				var memberId = user.MemberId;
				// A household has a handful of lists, so filtering in memory is simpler than querying inside the copies.
				var purchases = await session.Query<PurchasesView>().ToListAsync(cancellationToken);
				var mine = purchases.Where(p => p.Copies.Any(c => c.MemberIds.Contains(memberId))).ToList();

				if (mine.Count == 0) return TypedResults.Ok<IReadOnlyList<MyPurchase>>([]);

				var wishlists = await session.LoadManyAsync<WishlistView>(cancellationToken, mine.Select(x => x.WishlistId));
				var names = await NamesAsync(session, cancellationToken);
				var surpriseMe = await SurpriseMeAsync(session, memberId, cancellationToken);
				var purchasesByWishlist = mine.ToDictionary(x => x.WishlistId);

				IReadOnlyList<MyPurchase> result = wishlists
					.Where(w => w.OwnerId != memberId)
					.OrderBy(w => names.GetValueOrDefault(w.OwnerId, ""))
					.SelectMany(w => w.Items
						.Select(i => (Item: i, Writer: (Guid?)null))
						.Concat(purchasesByWishlist[w.Id].WriteIns.Select(x => (x.Item, Writer: (Guid?)x.WriterId)))
						.SelectMany(entry => {
							var (i, writer) = entry;
							// The copies past the quantity are the extras: the last ones gift-givers took. An open-ended item has none.
							return purchasesByWishlist[w.Id].CopiesOf(i.Id)
								.Select((c, index) => (Copy: c, Extra: !i.OpenEnded && index >= i.Quantity))
								.Where(x => x.Copy.MemberIds.Contains(memberId))
								.Select(x => {
									var others = x.Copy.MemberIds.Where(m => m != memberId).ToList();
									return new MyPurchase(
										w.Id, w.OwnerId, names.GetValueOrDefault(w.OwnerId, ""), i.Id, i.Name, i.Link, i.Price, i.Removed,
										ThumbnailPath.For(i), x.Copy.GroupGiftId,
										surpriseMe ? [] : others.Select(m => names.GetValueOrDefault(m, "")).ToList(),
										x.Extra, others.Count, x.Copy.BuyingNote,
										x.Copy.GroupGiftId is null ? purchasesByWishlist[w.Id].SolosOf(i.Id, memberId).ToList().IndexOf(x.Copy) : null,
										x.Copy.ShareOf(memberId),
										writer is not null,
										writer is { } id && (!surpriseMe || id == memberId) ? names.GetValueOrDefault(id, "") : null);
								});
						}))
					.ToList();

				return TypedResults.Ok(result);
			});

			var wishlists = endpoints.MapGroup("/wishlists");
			var mine = wishlists.MapGroup("/mine");

			mine.MapGet("/", async Task<Results<Ok<OwnWishlist>, NotFound>> (
				ClaimsPrincipal user,
				[FromServices] IQuerySession session,
				CancellationToken cancellationToken
			) => await OwnWishlistAsync(session, user.MemberId, cancellationToken) is { } wishlist
				? TypedResults.Ok(ToOwn(wishlist))
				: TypedResults.NotFound());

			mine.MapPut("/", async Task<Results<Ok<OwnWishlist>, NotFound, ValidationProblem>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromBody] RenameWishlist req,
				CancellationToken cancellationToken
			) => {
				var title = req.Name?.Trim();
				if (title?.Length is 0 or > MaxTitleLength) {
					return TypedResults.ValidationProblem(new Dictionary<string, string[]> {
						["name"] = [$"A title needs 1 to {MaxTitleLength} characters."],
					});
				}

				if (await OwnWishlistAsync(session, user.MemberId, cancellationToken) is not { } current) {
					return TypedResults.NotFound();
				}

				var stream = await session.Events.FetchForWriting<WishlistView>(current.Id, cancellationToken);
				stream.AppendOne(title is null ? new WishlistTitleCleared() : new WishlistRenamed(title));
				await session.SaveChangesAsync(cancellationToken);

				return TypedResults.Ok(ToOwn(stream.Aggregate! with { Title = title }));
			});

			mine.MapPut("/theme", async Task<Results<Ok<OwnWishlist>, NotFound, ValidationProblem>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromBody] ChooseWishlistTheme req,
				CancellationToken cancellationToken
			) => {
				// Only the shape: the app's catalog decides which ids it knows.
				if (req.ThemeId is { } themeId && !ThemeIdPattern().IsMatch(themeId)) {
					return TypedResults.ValidationProblem(new Dictionary<string, string[]> {
						["themeId"] = [ThemeIdRule],
					});
				}

				if (await OwnWishlistAsync(session, user.MemberId, cancellationToken) is not { } current) {
					return TypedResults.NotFound();
				}

				var stream = await session.Events.FetchForWriting<WishlistView>(current.Id, cancellationToken);
				var chosen = new WishlistThemeChosen(req.ThemeId);
				stream.AppendOne(chosen);
				await session.SaveChangesAsync(cancellationToken);

				return TypedResults.Ok(ToOwn(stream.Aggregate!.Apply(chosen)));
			});

			mine.MapPost("/items", async Task<Results<Created<OwnItem>, NotFound, ValidationProblem>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromBody] ItemRequest req,
				CancellationToken cancellationToken
			) => {
				if (Validate(req) is { } errors) return TypedResults.ValidationProblem(errors);
				if (await OwnWishlistAsync(session, user.MemberId, cancellationToken) is not { } current) {
					return TypedResults.NotFound();
				}

				var stream = await session.Events.FetchForWriting<WishlistView>(current.Id, cancellationToken);
				var added = new ItemAdded(
					Guid.CreateVersion7(),
					req.Name.Trim(),
					Clean(req.Link),
					req.Price,
					Clean(req.Notes),
					req.ReallyWant,
					Position: 0,
					req.OpenEnded == true ? 1 : req.Quantity ?? 1,
					req.GoodForGroupGift ?? false,
					req.OpenEnded ?? false);

				stream.AppendOne(added);
				await session.SaveChangesAsync(cancellationToken);

				// No thumbnail yet: a background job looks for it. The database stamps the event, so this added time is close but not exact.
				var item = ToOwn(WishlistItem.From(added, DateTimeOffset.UtcNow));
				return TypedResults.Created($"/api/wishlists/mine/items/{item.Id}", item);
			});

			mine.MapPost("/items/import", async Task<Results<Ok<ImportResult>, NotFound, ValidationProblem>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromBody] ImportRequest req,
				CancellationToken cancellationToken
			) => {
				if (Validate(req) is { } errors) return TypedResults.ValidationProblem(errors);
				if (await OwnWishlistAsync(session, user.MemberId, cancellationToken) is not { } current) {
					return TypedResults.NotFound();
				}

				var stream = await session.Events.FetchForWriting<WishlistView>(current.Id, cancellationToken);
				// Import only adds items: it skips anything already on the wishlist or earlier in the file.
				var seen = stream.Aggregate!.CurrentItems
					.Select(x => DuplicateKey(x.Name, x.Link))
					.ToHashSet(StringComparer.Ordinal);
				// Put the added items on top, in the file's order.
				var added = req.Items
					.Select(x => new ItemAdded(
						Guid.CreateVersion7(), x.Name.Trim(), Clean(x.Link), x.Price, Clean(x.Notes), x.ReallyWant,
						Quantity: x.OpenEnded == true ? 1 : x.Quantity ?? 1, GoodForGroupGift: x.GoodForGroupGift ?? false,
						OpenEnded: x.OpenEnded ?? false))
					.Where(x => seen.Add(DuplicateKey(x.Name, x.Link)))
					.Select((x, i) => x with { Position = i })
					.ToList();

				// One save, so a failure adds nothing and gift-givers never see a half-imported wishlist.
				stream.AppendMany(added);
				await session.SaveChangesAsync(cancellationToken);

				// No thumbnails yet: a background job looks for them, as for items added by hand.
				var now = DateTimeOffset.UtcNow;
				IReadOnlyList<OwnItem> items = added
					.Select(x => ToOwn(WishlistItem.From(x, now)))
					.ToList();
				return TypedResults.Ok(new ImportResult(items, req.Items.Count - items.Count));
			});

			mine.MapPut("/order", async Task<Results<Ok<OwnWishlist>, NotFound, ValidationProblem>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromBody] ReorderRequest req,
				CancellationToken cancellationToken
			) => {
				if (req.ItemIds is not { Count: <= MaxReorderItems } itemIds) {
					return TypedResults.ValidationProblem(new Dictionary<string, string[]> {
						["itemIds"] = [$"Reorder at most {MaxReorderItems} items at a time."],
					});
				}

				if (await OwnWishlistAsync(session, user.MemberId, cancellationToken) is not { } current) {
					return TypedResults.NotFound();
				}

				// An exclusive lock queues saves from two phones at once instead of rejecting one, so the last save sets the order.
				var stream = await session.Events.FetchForExclusiveWriting<WishlistView>(current.Id, cancellationToken);
				var reordered = stream.Aggregate!.Reorder(itemIds);
				stream.AppendOne(reordered);
				await session.SaveChangesAsync(cancellationToken);

				return TypedResults.Ok(ToOwn(stream.Aggregate.Apply(reordered)));
			});

			mine.MapPut("/items/{itemId:guid}", async Task<Results<Ok<OwnItem>, NotFound, ValidationProblem>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid itemId,
				[FromBody] ItemRequest req,
				CancellationToken cancellationToken
			) => {
				if (Validate(req) is { } errors) return TypedResults.ValidationProblem(errors);
				if (await OwnWishlistAsync(session, user.MemberId, cancellationToken) is not { } current) {
					return TypedResults.NotFound();
				}

				var stream = await session.Events.FetchForWriting<WishlistView>(current.Id, cancellationToken);
				if (stream.Aggregate?.FindCurrent(itemId) is not { } existing) return TypedResults.NotFound();

				var openEnded = req.OpenEnded ?? existing.OpenEnded;
				var quantity = req.Quantity ?? existing.Quantity;
				if (openEnded) quantity = existing.Quantity;
				else if (existing.OpenEnded) {
					// Without a quantity from the owner, bring it back at the copies taken, so no gift-giver's copy turns into an extra.
					var purchases = await session.LoadAsync<PurchasesView>(current.PurchasesId, cancellationToken);
					quantity = req.Quantity ?? Math.Clamp(purchases?.CopiesOf(itemId).Count() ?? 0, 1, MaxQuantity);
				}

				var edited = new ItemEdited(
					itemId, req.Name.Trim(), Clean(req.Link), req.Price, Clean(req.Notes), req.ReallyWant,
					quantity, req.GoodForGroupGift ?? existing.GoodForGroupGift, openEnded);
				stream.AppendOne(edited);
				await session.SaveChangesAsync(cancellationToken);

				return TypedResults.Ok(ToOwn(stream.Aggregate!.Apply(edited).FindCurrent(itemId)!));
			});

			mine.MapDelete("/items/{itemId:guid}", async Task<Results<NoContent, NotFound>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid itemId,
				CancellationToken cancellationToken
			) => {
				if (await OwnWishlistAsync(session, user.MemberId, cancellationToken) is not { } current) {
					return TypedResults.NotFound();
				}

				var stream = await session.Events.FetchForWriting<WishlistView>(current.Id, cancellationToken);
				if (stream.Aggregate?.FindCurrent(itemId) is null) return TypedResults.NotFound();

				stream.AppendOne(new ItemRemoved(itemId));
				await session.SaveChangesAsync(cancellationToken);
				return TypedResults.NoContent();
			});

			wishlists.MapGet("/{id:guid}", async Task<Results<Ok<GiftWishlist>, RedirectHttpResult, NotFound>> (
				ClaimsPrincipal user,
				[FromServices] IQuerySession session,
				[FromRoute] Guid id,
				CancellationToken cancellationToken
			) => {
				var wishlist = await session.LoadAsync<WishlistView>(id, cancellationToken);
				if (wishlist is null) return TypedResults.NotFound();

				// The owner never sees bought marks, even when asking for their own list by id.
				if (wishlist.OwnerId == user.MemberId) return TypedResults.Redirect("/api/wishlists/mine");

				var purchases = await session.LoadAsync<PurchasesView>(wishlist.PurchasesId, cancellationToken);
				var names = await NamesAsync(session, cancellationToken);
				var surpriseMe = await SurpriseMeAsync(session, user.MemberId, cancellationToken);
				// Surprise me keeps everyone but the viewer nameless, down to the ids, and keeps their shares for the total.
				Giver ToGiver(TakenCopy c, Guid m) => surpriseMe && m != user.MemberId
					? new Giver(null, null, c.ShareOf(m))
					: new Giver(m, names.GetValueOrDefault(m, ""), c.ShareOf(m));

				Giver ToWriter(Guid m) => surpriseMe && m != user.MemberId ? new Giver(null, null) : new Giver(m, names.GetValueOrDefault(m, ""));

				// A removed item stays only while someone holds a copy of it.
				List<GiftItem> ToGift(IEnumerable<(WishlistItem Item, Guid? Writer)> items) => items
					.Select(x => (x.Item, x.Writer, Copies: purchases?.CopiesOf(x.Item.Id).ToList() ?? []))
					.Where(x => !x.Item.Removed || x.Copies.Count > 0)
					.Select(x => new GiftItem(
						x.Item.Id, x.Item.Name, x.Item.Link, x.Item.Price, x.Item.Notes, x.Item.ReallyWant, x.Item.Removed,
						ThumbnailPath.For(x.Item), x.Item.Quantity, x.Item.GoodForGroupGift,
						x.Copies
							// A buying note names nobody, so Surprise me leaves it in place.
							.Select(c => new GiftCopy(c.GroupGiftId, c.MemberIds.Select(m => ToGiver(c, m)).ToList(), c.BuyingNote))
							.ToList(),
						x.Item.OpenEnded,
						x.Item.AddedAt,
						x.Writer is { } writer ? ToWriter(writer) : null))
					.ToList();

				return TypedResults.Ok(new GiftWishlist(
					wishlist.Id, wishlist.Title, wishlist.OwnerId, names.GetValueOrDefault(wishlist.OwnerId, ""),
					ToGift(wishlist.Items.Select(x => (x, (Guid?)null))),
					ToGift(purchases?.WriteIns.Select(x => (x.Item, (Guid?)x.WriterId)) ?? []),
					wishlist.ThemeId));
			});

			endpoints.MapGet("/items/{itemId:guid}/thumbnail", async Task<Results<FileContentHttpResult, NotFound>> (
				HttpContext context,
				[FromServices] IQuerySession session,
				[FromServices] ThumbnailClient thumbnails,
				[FromRoute] Guid itemId,
				CancellationToken cancellationToken
			) => {
				// Any member may see any item's thumbnail; the image comes only from the stored URL, never from the request.
				var wishlist = await session.Query<WishlistView>()
					.FirstOrDefaultAsync(w => w.Items.Any(i => i.Id == itemId), cancellationToken);
				// An id on no wishlist may belong to a write-in. A household has a handful of lists, so looking through write-ins
				// in memory is simpler than querying inside them.
				var url = wishlist is not null
					? wishlist.Find(itemId)?.ThumbnailUrl
					: (await session.Query<PurchasesView>().ToListAsync(cancellationToken))
					.Select(x => x.FindWriteIn(itemId)?.Item.ThumbnailUrl)
					.FirstOrDefault(x => x is not null);
				if (url is null) return TypedResults.NotFound();

				var image = await thumbnails.DownloadAsync(url, cancellationToken);
				if (image is null) return TypedResults.NotFound();

				context.Response.Headers.CacheControl = "private, max-age=86400";
				context.Response.Headers.XContentTypeOptions = "nosniff";
				return TypedResults.File(image.Bytes, image.ContentType);
			});

			// Gift-givers write in items on someone else's wishlist. The owner's own endpoints never read them.
			var writeIns = wishlists.MapGroup("/{id:guid}/write-ins");

			writeIns.MapPost("/", async Task<Results<Created, NotFound, ProblemHttpResult>> (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromBody] WriteInRequest req,
				CancellationToken cancellationToken
			) => {
				if (Validate(req) is { } errors) return ValidationProblemResult(errors);
				if (await session.LoadAsync<WishlistView>(id, cancellationToken) is not { } wishlist) return TypedResults.NotFound();
				if (wishlist.OwnerId == user.MemberId) {
					return TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "You can't write in items on your own wishlist.");
				}

				var stream = await session.Events.FetchForWriting<PurchasesView>(wishlist.PurchasesId, cancellationToken);
				var added = new WriteInAdded(
					Guid.CreateVersion7(), user.MemberId, req.Name.Trim(), Clean(req.Link), req.Price, Clean(req.Notes),
					req.OpenEnded == true ? 1 : req.Quantity ?? 1, req.GoodForGroupGift ?? false, req.OpenEnded ?? false);
				stream.AppendOne(added);
				if (req.GettingIt) stream.AppendOne(new ItemMarkedBought(added.ItemId, user.MemberId));
				await session.SaveChangesAsync(cancellationToken);

				// No thumbnail yet: a background job looks for it, as for the owner's items.
				return TypedResults.Created($"/api/wishlists/{id}/write-ins/{added.ItemId}");
			});

			writeIns.MapPut("/{itemId:guid}", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromBody] WriteInRequest req,
				CancellationToken cancellationToken
			) => Validate(req) is { } errors
				? Task.FromResult<Results<NoContent, NotFound, ProblemHttpResult>>(ValidationProblemResult(errors))
				: ChangeWriteInAsync(user, session, id, itemId, cancellationToken, (purchases, writeIn) => {
					var existing = writeIn.Item;
					var openEnded = req.OpenEnded ?? existing.OpenEnded;
					// As on the owner's items: turning open-ended off brings the quantity back at the copies taken.
					var quantity = openEnded ? existing.Quantity
						: existing.OpenEnded ? req.Quantity ?? Math.Clamp(purchases.CopiesOf(itemId).Count(), 1, MaxQuantity)
						: req.Quantity ?? existing.Quantity;
					return new WriteInEdited(
						itemId, req.Name.Trim(), Clean(req.Link), req.Price, Clean(req.Notes),
						quantity, req.GoodForGroupGift ?? existing.GoodForGroupGift, openEnded);
				}));

			writeIns.MapDelete("/{itemId:guid}", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				CancellationToken cancellationToken
			) => ChangeWriteInAsync(user, session, id, itemId, cancellationToken, (purchases, _) =>
				// A group gift on the write-in keeps it, since others chip in on it. Solo copies keep a removed write-in visible to their holders.
				purchases.CopiesOf(itemId).Any(x => x.GroupGiftId is not null) ? null : new WriteInRemoved(itemId)));

			// Gift-givers change the marks on someone else's item or write-in: Mark bought, Group gift and Chip in.
			var item = wishlists.MapGroup("/{id:guid}/items/{itemId:guid}");

			item.MapPut("/bought", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] MarkBought? req,
				CancellationToken cancellationToken
			) => CleanBuyingNote(req?.BuyingNote, out var note) is { } invalid
				? Task.FromResult<Results<NoContent, NotFound, ProblemHttpResult>>(invalid)
				: ChangeMarksAsync(user, session, id, itemId, currentOnly: true, cancellationToken, (purchases, wishlistItem, memberId) => {
					if (!purchases.HasFreeCopy(wishlistItem)) return null;
					var marked = new ItemMarkedBought(itemId, memberId);
					if (note is null) return [marked];
					// The new copy comes after the member's other copies of the item.
					return [marked, new BuyingNoteSet(itemId, memberId, null, purchases.SolosOf(itemId, memberId).Count(), note)];
				}, refuse: (purchases, memberId) => RefusePastCopyCap(purchases, itemId, memberId)));

			item.MapPut("/bought/buying-note", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromBody] SetBuyingNote req,
				CancellationToken cancellationToken
			) => SetBuyingNoteAsync(user, session, id, itemId, null, req, cancellationToken));

			item.MapPut("/group-gifts/{groupGiftId:guid}/buying-note", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromRoute] Guid groupGiftId,
				[FromBody] SetBuyingNote req,
				CancellationToken cancellationToken
			) => SetBuyingNoteAsync(user, session, id, itemId, groupGiftId, req, cancellationToken));

			item.MapDelete("/bought", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromQuery] int? copy,
				CancellationToken cancellationToken
			) => ChangeMarksAsync(user, session, id, itemId, currentOnly: false, cancellationToken, (purchases, _, memberId) =>
				purchases.HoldsSolo(itemId, memberId) ? purchases.Unmark(itemId, memberId, copy ?? 0) : []));

			item.MapPost("/group-gifts", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromBody] StartGroupGift req,
				CancellationToken cancellationToken
			) => ChangeMarksAsync(user, session, id, itemId, currentOnly: true, cancellationToken, (purchases, wishlistItem, memberId) => {
				var started = new GroupGiftStarted(itemId, Guid.CreateVersion7(), memberId);
				if (!req.FromMine) return purchases.HasFreeCopy(wishlistItem) ? [started] : null;
				// Opening my copy to others swaps it for a group gift in one save, so the copy never counts as free.
				if (purchases.Unmark(itemId, memberId, req.Copy) is not { } unmarked) return null;
				// The group gift keeps the copy's buying note.
				var note = purchases.SolosOf(itemId, memberId).ElementAt(req.Copy).BuyingNote;
				return note is null
					? [..unmarked, started]
					: [..unmarked, started, new BuyingNoteSet(itemId, memberId, started.GroupGiftId, 0, note)];
			}, refuse: (purchases, memberId) => req.FromMine ? null : RefusePastCopyCap(purchases, itemId, memberId)));

			item.MapPut("/group-gifts/{groupGiftId:guid}", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromRoute] Guid groupGiftId,
				CancellationToken cancellationToken
			) => ChangeMarksAsync(user, session, id, itemId, currentOnly: true, cancellationToken, (purchases, _, memberId) =>
				purchases.GroupGift(groupGiftId) is not { } gift || gift.ItemId != itemId ? null
				: gift.MemberIds.Contains(memberId) ? []
				: [new ChippedIn(groupGiftId, memberId)],
				refuse: (purchases, memberId) => purchases.GroupGift(groupGiftId)?.MemberIds.Contains(memberId) == true
					? null
					: RefusePastCopyCap(purchases, itemId, memberId)));

			item.MapDelete("/group-gifts/{groupGiftId:guid}", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromRoute] Guid groupGiftId,
				CancellationToken cancellationToken
			) => ChangeMarksAsync(user, session, id, itemId, currentOnly: false, cancellationToken, (purchases, _, memberId) =>
				purchases.GroupGift(groupGiftId)?.MemberIds.Contains(memberId) == true ? [new LeftGroupGift(groupGiftId, memberId)] : []));

			item.MapPut("/group-gifts/{groupGiftId:guid}/share", (
				ClaimsPrincipal user,
				[FromServices] IDocumentSession session,
				[FromRoute] Guid id,
				[FromRoute] Guid itemId,
				[FromRoute] Guid groupGiftId,
				[FromBody] SetShare req,
				CancellationToken cancellationToken
			) => req.Share is { } share && (share <= 0 || decimal.Round(share, 2) != share)
				? Task.FromResult<Results<NoContent, NotFound, ProblemHttpResult>>(TypedResults.Problem(
					statusCode: StatusCodes.Status400BadRequest,
					title: "Your share must be more than zero, with at most two decimals."))
				: ChangeMarksAsync(user, session, id, itemId, currentOnly: false, cancellationToken,
					(purchases, _, memberId) =>
						purchases.GroupGift(groupGiftId) is not { } gift || gift.ItemId != itemId ? null
						: gift.ShareOf(memberId) == req.Share ? []
						: [new ShareSet(groupGiftId, memberId, req.Share)],
					refuse: (purchases, memberId) => purchases.GroupGift(groupGiftId)?.MemberIds.Contains(memberId) == false
						? "Only gift-givers in this group gift can change their share."
						: null));
		}
	}

	/// <summary>
	/// Cleans a typed buying note into <paramref name="note" />, null when blank, or returns the problem with it.
	/// </summary>
	private static ProblemHttpResult? CleanBuyingNote(string? typed, out string? note) {
		note = Clean(typed);
		return note is { Length: > MaxBuyingNoteLength }
			? ValidationProblemResult(new() { ["buyingNote"] = [$"Keep your buying note to {MaxBuyingNoteLength} characters."] })
			: null;
	}

	/// <summary>A validation problem, as ValidationProblem would send, that fits the mark and write-in endpoints' result types.</summary>
	private static ProblemHttpResult ValidationProblemResult(Dictionary<string, string[]> errors) =>
		TypedResults.Problem(new HttpValidationProblemDetails(errors) { Status = StatusCodes.Status400BadRequest });

	/// <summary>
	/// Decides and saves the writer's change to their write-in. <paramref name="change" /> returns the event to append, or null
	/// when a group gift on the write-in stops the change.
	/// </summary>
	private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> ChangeWriteInAsync(
		ClaimsPrincipal user,
		IDocumentSession session,
		Guid wishlistId,
		Guid itemId,
		CancellationToken cancellationToken,
		Func<PurchasesView, WriteIn, object?> change
	) {
		// The owner gets the same answer as for an id that doesn't exist, so nothing hints at a write-in.
		var wishlist = await session.LoadAsync<WishlistView>(wishlistId, cancellationToken);
		if (wishlist is null || wishlist.OwnerId == user.MemberId) return TypedResults.NotFound();

		var stream = await session.Events.FetchForWriting<PurchasesView>(wishlist.PurchasesId, cancellationToken);
		if (stream.Aggregate?.FindWriteIn(itemId) is not { Item.Removed: false } writeIn) return TypedResults.NotFound();
		if (writeIn.WriterId != user.MemberId) {
			return TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Only its writer can change this write-in.");
		}

		if (change(stream.Aggregate, writeIn) is not { } e) {
			return TypedResults.Problem(
				statusCode: StatusCodes.Status409Conflict,
				title: "Gift-givers started a group gift on this write-in, so you can't remove it.");
		}

		stream.AppendOne(e);
		await session.SaveChangesAsync(cancellationToken);
		return TypedResults.NoContent();
	}

	/// <summary>Sets the buying note on one of my own copies, or on a group gift I'm in when <paramref name="groupGiftId" /> is set.</summary>
	private static Task<Results<NoContent, NotFound, ProblemHttpResult>> SetBuyingNoteAsync(
		ClaimsPrincipal user,
		IDocumentSession session,
		Guid wishlistId,
		Guid itemId,
		Guid? groupGiftId,
		SetBuyingNote req,
		CancellationToken cancellationToken
	) => CleanBuyingNote(req.Note, out var note) is { } invalid
		? Task.FromResult<Results<NoContent, NotFound, ProblemHttpResult>>(invalid)
		: ChangeMarksAsync(user, session, wishlistId, itemId, currentOnly: false, cancellationToken,
			(purchases, _, memberId) =>
				// No events for a member without a copy, so that `refuse` turns them down with a 403 rather than a conflict.
				groupGiftId is null && !purchases.HoldsSolo(itemId, memberId) ? []
				: purchases.CopyForNote(itemId, memberId, groupGiftId, req.Copy) is not { } copy ? null
				: copy.BuyingNote == note ? []
				: [new BuyingNoteSet(itemId, memberId, groupGiftId, req.Copy, note)],
			refuse: (purchases, memberId) => (groupGiftId is { } id
				? purchases.GroupGift(id)?.MemberIds.Contains(memberId) == false
				: !purchases.HoldsSolo(itemId, memberId))
				? "Only the gift-givers on this copy can change its buying note."
				: null);

	/// <summary>
	/// Decides and saves a change to the marks on someone else's item. <paramref name="change" /> returns the events to append,
	/// none when the change already happened, or null when it can't happen. <paramref name="refuse" /> returns why the
	/// change isn't the caller's to make, or null when it is.
	/// </summary>
	private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> ChangeMarksAsync(
		ClaimsPrincipal user,
		IDocumentSession session,
		Guid wishlistId,
		Guid itemId,
		bool currentOnly,
		CancellationToken cancellationToken,
		Func<PurchasesView, WishlistItem, Guid, object[]?> change,
		Func<PurchasesView, Guid, string?>? refuse = null
	) {
		var memberId = user.MemberId;
		var wishlist = await session.LoadAsync<WishlistView>(wishlistId, cancellationToken);
		if (wishlist is null) return TypedResults.NotFound();
		var listed = currentOnly ? wishlist.FindCurrent(itemId) : wishlist.Find(itemId);
		// The owner never reaches a write-in, so its id looks to them like one that doesn't exist.
		if (wishlist.OwnerId == memberId) return listed is null ? TypedResults.NotFound() : OwnerForbidden();

		var stream = await session.Events.FetchForWriting<PurchasesView>(wishlist.PurchasesId, cancellationToken);
		var purchases = stream.Aggregate ?? new(wishlist.PurchasesId, wishlist.Id, []);
		var writeIn = purchases.FindWriteIn(itemId)?.Item;
		if ((listed ?? (currentOnly && writeIn?.Removed == true ? null : writeIn)) is not { } wishlistItem) return TypedResults.NotFound();
		var events = change(purchases, wishlistItem, memberId);
		if (events is null) {
			return TypedResults.Problem(
				statusCode: StatusCodes.Status409Conflict,
				title: "Someone changed this item. Check the list and try again.");
		}

		if (refuse?.Invoke(purchases, memberId) is { } refusal) {
			return TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: refusal);
		}

		stream.AppendMany(events);
		await session.SaveChangesAsync(cancellationToken);
		return TypedResults.NoContent();
	}

	private static async Task<Dictionary<Guid, string>> NamesAsync(IQuerySession session, CancellationToken cancellationToken) =>
		(await session.Query<MemberView>().ToListAsync(cancellationToken)).ToDictionary(x => x.Id, x => x.DisplayName);

	private static async Task<bool> SurpriseMeAsync(IQuerySession session, Guid memberId, CancellationToken cancellationToken) =>
		(await session.LoadAsync<MemberView>(memberId, cancellationToken))?.SurpriseMe ?? false;

	private static ProblemHttpResult OwnerForbidden() => TypedResults.Problem(
		statusCode: StatusCodes.Status403Forbidden,
		title: "You can't see or change bought marks on your own wishlist.");

	/// <summary>The signed-in member as the app sees them, or null when the member or their wishlist doesn't exist.</summary>
	private static async Task<Me?> MeAsync(IQuerySession session, MemberView? member, CancellationToken cancellationToken) {
		if (member is null || await OwnWishlistAsync(session, member.Id, cancellationToken) is not { } wishlist) return null;
		var appearance = member.Appearance is { } a ? new Appearance(a.ThemeId, a.Mode) : null;
		return new Me(
			member.Id, member.Email, member.DisplayName, member.AvatarUrl, wishlist.Id, appearance, member.GoogleName, member.ChosenName,
			member.SurpriseMe);
	}

	private static Task<WishlistView?> OwnWishlistAsync(IQuerySession session, Guid memberId, CancellationToken cancellationToken) =>
		session.Query<WishlistView>().FirstOrDefaultAsync(x => x.OwnerId == memberId, cancellationToken);

	private static OwnWishlist ToOwn(WishlistView wishlist) => new(
		wishlist.Id,
		wishlist.Title,
		wishlist.CurrentItems.Select(ToOwn).ToList(),
		wishlist.ThemeId);

	private static OwnItem ToOwn(WishlistItem x) =>
		new(x.Id, x.Name, x.Link, x.Price, x.Notes, x.ReallyWant, ThumbnailPath.For(x), x.Quantity, x.GoodForGroupGift, x.OpenEnded, x.AddedAt);

	/// <summary>Refuses a gift-giver another copy of an item once they hold as many as any quantity allows, so a stuck finger can't flood an open-ended item.</summary>
	private static string? RefusePastCopyCap(PurchasesView purchases, Guid itemId, Guid memberId) =>
		purchases.CopiesHeldBy(itemId, memberId) >= MaxQuantity ? $"You can give at most {MaxQuantity} of one item." : null;

	/// <summary>
	/// Two items are the same when they share a link, or a name when neither has a link.
	/// The phone's preview matches items the same way: both lower-case names, which (unlike upper-casing) maps letters one to one.
	/// </summary>
	private static string DuplicateKey(string name, string? link) =>
		Clean(link) is { } l ? $"link:{l}" : $"name:{name.Trim().ToLowerInvariant()}";

	private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

	/// <summary>Checks every item again, even though the phone already did: one bad item rejects the whole import.</summary>
	internal static Dictionary<string, string[]>? Validate(ImportRequest req) {
		if (req.Items is not { Count: > 0 and <= MaxImportItems } items) {
			return new Dictionary<string, string[]> {
				["items"] = [$"Import between 1 and {MaxImportItems} items at a time."],
			};
		}

		var errors = new Dictionary<string, string[]>();
		for (var i = 0; i < items.Count; i++) {
			if (items[i] is not { } item) {
				errors[$"items[{i}]"] = ["Item is required."];
				continue;
			}

			foreach (var (field, messages) in Validate(item) ?? []) {
				errors[$"items[{i}].{field}"] = messages;
			}
		}

		return errors.Count > 0 ? errors : null;
	}

	/// <summary>Checks a write-in as an item, and refuses "really want", which only the owner can say.</summary>
	internal static Dictionary<string, string[]>? Validate(WriteInRequest req) {
		var errors = Validate(req.AsItem()) ?? new();
		if (req.ReallyWant) errors["reallyWant"] = ["Only the owner can say they really want something."];
		return errors.Count > 0 ? errors : null;
	}

	internal static Dictionary<string, string[]>? Validate(ItemRequest req) {
		var errors = new Dictionary<string, string[]>();
		var name = req.Name?.Trim() ?? "";

		if (name.Length is 0 or > MaxNameLength) {
			errors["name"] = [$"Name is required and must be at most {MaxNameLength} characters."];
		}

		if (Clean(req.Link) is { } link
		    && (link.Length > MaxLinkLength
		        || !Uri.TryCreate(link, UriKind.Absolute, out var uri)
		        || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))) {
			errors["link"] = ["Link must be an http or https URL."];
		}

		if (req.Price is < 0) {
			errors["price"] = ["Price can't be negative."];
		}

		// An open-ended item ignores its quantity.
		if (req.OpenEnded != true && req.Quantity is < 1 or > MaxQuantity) {
			errors["quantity"] = [$"Quantity must be between 1 and {MaxQuantity}."];
		}

		if (req.Notes is { Length: > MaxNotesLength }) {
			errors["notes"] = [$"Notes must be at most {MaxNotesLength} characters."];
		}

		return errors.Count > 0 ? errors : null;
	}
}
