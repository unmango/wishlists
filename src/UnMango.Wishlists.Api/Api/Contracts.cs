using System.Reflection;

namespace UnMango.Wishlists.Api.Api;

/// <param name="DisplayName">The name other members see: <paramref name="ChosenName" /> when set, else <paramref name="GoogleName" />.</param>
/// <param name="Appearance">Null until the member chooses one.</param>
public sealed record Me(
	Guid Id,
	string Email,
	string DisplayName,
	string? AvatarUrl,
	Guid WishlistId,
	Appearance? Appearance,
	string GoogleName,
	string? ChosenName,
	bool SurpriseMe);

/// <summary>Turns Surprise me on or off for the signed-in member.</summary>
public sealed record ChooseSurpriseMe(bool On);

/// <summary>The name a member wants others to see, or null to go back to their Google name.</summary>
public sealed record ChooseDisplayName(string? Name);

/// <summary>A member's theme, and whether it follows the phone's light or dark setting.</summary>
/// <param name="ThemeId">Any well-formed id. The app shows its default theme for an id it doesn't know.</param>
/// <param name="Mode"><c>phone</c>, <c>light</c> or <c>dark</c>.</param>
public sealed record Appearance(string ThemeId, string Mode);

public sealed record Member(
	Guid Id,
	string DisplayName,
	string? AvatarUrl,
	Guid WishlistId,
	int ItemCount,
	int ReallyWantCount,
	string? WishlistTitle,
	string? WishlistThemeId);

/// <summary>An item the owner saves.</summary>
/// <param name="Quantity">
/// Defaults to one, or to the item's current quantity on an edit, for phones still on an older release. An open-ended item ignores it.
/// </param>
/// <param name="OpenEnded">Defaults to false, or to the item's current flag on an edit, for phones still on an older release.</param>
public sealed record ItemRequest(
	string Name,
	string? Link,
	decimal? Price,
	string? Notes,
	bool ReallyWant,
	int? Quantity = null,
	bool? GoodForGroupGift = null,
	bool? OpenEnded = null);

/// <summary>A write-in a gift-giver saves on someone else's wishlist: an item's fields, less "really want".</summary>
/// <param name="Quantity">Defaults to one, or to the write-in's current quantity on an edit.</param>
/// <param name="ReallyWant">Only the owner says what they really want, so the API refuses true.</param>
/// <param name="GettingIt">On adding, also marks one copy bought for the writer. Edits ignore it.</param>
/// <param name="OpenEnded">Gift-givers may take any number of copies. Defaults to false, or to the write-in's current setting on an edit.</param>
public sealed record WriteInRequest(
	string Name,
	string? Link,
	decimal? Price,
	string? Notes,
	int? Quantity = null,
	bool? GoodForGroupGift = null,
	bool ReallyWant = false,
	bool GettingIt = false,
	bool? OpenEnded = null)
{
	public ItemRequest AsItem() => new(Name, Link, Price, Notes, ReallyWant, Quantity, GoodForGroupGift, OpenEnded);
}

/// <summary>Takes a free copy for a group gift, or with <paramref name="FromMine" /> opens a copy I marked bought to others.</summary>
/// <param name="Copy">With <paramref name="FromMine" />, which of my own copies of the item to open, counted from zero.</param>
public sealed record StartGroupGift(bool FromMine = false, int Copy = 0);

/// <summary>Marks a copy bought, optionally saying what I'm getting.</summary>
public sealed record MarkBought(string? BuyingNote = null);

/// <summary>What the gift-givers on a copy are getting, or null or blank to clear it.</summary>
/// <param name="Copy">Which of my own copies of the item, counted from zero. Group gifts ignore it.</param>
public sealed record SetBuyingNote(string? Note, int Copy = 0);

/// <summary>What I put into a group gift, or null to clear my share.</summary>
public sealed record SetShare(decimal? Share);

/// <summary>The owner's new wishlist title, or null to clear it.</summary>
public sealed record RenameWishlist(string? Name);

/// <summary>The wishlist theme gift-givers see on my wishlist, or null to show them their own appearance.</summary>
/// <param name="ThemeId">Any well-formed id, as for an appearance.</param>
public sealed record ChooseWishlistTheme(string? ThemeId);

/// <summary>Items to add to your own wishlist at once, from a file the owner picked.</summary>
public sealed record ImportRequest(IReadOnlyList<ItemRequest> Items);

/// <summary>The owner's new order for their wishlist: item ids, top first.</summary>
public sealed record ReorderRequest(IReadOnlyList<Guid> ItemIds);

/// <summary>What an import added, and how many items it skipped because they were already on the wishlist.</summary>
public sealed record ImportResult(IReadOnlyList<OwnItem> Added, int Skipped);

/// <summary>An item as its owner sees it. Deliberately has no bought fields.</summary>
/// <param name="Thumbnail">Path to the item's thumbnail image, when one was found from its link.</param>
public sealed record OwnItem(
	Guid Id,
	string Name,
	string? Link,
	decimal? Price,
	string? Notes,
	bool ReallyWant,
	string? Thumbnail,
	int Quantity,
	bool GoodForGroupGift,
	bool OpenEnded,
	DateTimeOffset AddedAt);

/// <summary>A wishlist as its owner sees it. Deliberately has no bought fields.</summary>
public sealed record OwnWishlist(Guid Id, string? Title, IReadOnlyList<OwnItem> Items, string? ThemeId);

/// <summary>An item as a gift-giver sees it.</summary>
/// <param name="RemovedByOwner">On a write-in, whether its writer removed it.</param>
/// <param name="Writer">Who wrote in this item, on a write-in. Null on the owner's items.</param>
public sealed record GiftItem(
	Guid Id,
	string Name,
	string? Link,
	decimal? Price,
	string? Notes,
	bool ReallyWant,
	bool RemovedByOwner,
	string? Thumbnail,
	int Quantity,
	bool GoodForGroupGift,
	IReadOnlyList<GiftCopy> Copies,
	bool OpenEnded,
	DateTimeOffset AddedAt,
	Giver? Writer = null);

/// <summary>A taken copy: one gift-giver's, or a group gift's when it has a <paramref name="GroupGiftId" />.</summary>
/// <param name="BuyingNote">What the gift-givers on this copy are getting, when they said.</param>
public sealed record GiftCopy(Guid? GroupGiftId, IReadOnlyList<Giver> Givers, string? BuyingNote = null);

/// <param name="Id">Null when the viewer has Surprise me on and this gift-giver isn't them.</param>
/// <param name="Name">Null when the viewer has Surprise me on and this gift-giver isn't them.</param>
/// <param name="Share">What this gift-giver put into a group gift, when they set one.</param>
public sealed record Giver(Guid? Id, string? Name, decimal? Share = null);

/// <summary>A wishlist as a gift-giver sees it.</summary>
/// <param name="WriteIns">What gift-givers wrote in on the wishlist, newest first. The owner never sees these.</param>
public sealed record GiftWishlist(
	Guid Id,
	string? Title,
	Guid OwnerId,
	string OwnerName,
	IReadOnlyList<GiftItem> Items,
	IReadOnlyList<GiftItem> WriteIns,
	string? ThemeId);

/// <summary>A copy the signed-in member took on someone else's list, alone or in a group gift.</summary>
/// <param name="Others">The names of everyone else in the group gift, or none when the member has Surprise me on.</param>
/// <param name="OtherCount">How many others are in the group gift.</param>
/// <param name="OwnerWantsFewer">The owner lowered the quantity below the copies gift-givers took.</param>
/// <param name="Copy">Which of my own copies of the item this is, counted from zero; null for a group gift.</param>
/// <param name="Share">What I put into the group gift, when I set one.</param>
/// <param name="RemovedByOwner">On a write-in, whether its writer removed it.</param>
/// <param name="WriteIn">Whether a gift-giver wrote in the item rather than the owner adding it.</param>
/// <param name="WriterName">Who wrote in the item, or null on the owner's items or when the member has Surprise me on.</param>
public sealed record MyPurchase(
	Guid WishlistId,
	Guid OwnerId,
	string OwnerName,
	Guid ItemId,
	string Name,
	string? Link,
	decimal? Price,
	bool RemovedByOwner,
	string? Thumbnail,
	Guid? GroupGiftId,
	IReadOnlyList<string> Others,
	bool OwnerWantsFewer,
	int OtherCount,
	string? BuyingNote,
	int? Copy,
	decimal? Share,
	bool WriteIn = false,
	string? WriterName = null);

/// <summary>Where members check whether Wishlists is up. Both are null until the maintainer sets one up.</summary>
/// <param name="Badge">The Gatus health badge for the Wishlists endpoint, a plain SVG image.</param>
public sealed record StatusPage(string? Url, string? Badge)
{
	public static StatusPage From(string? url, string? endpointKey) {
		if (string.IsNullOrWhiteSpace(url)) return new(null, null);
		if (string.IsNullOrWhiteSpace(endpointKey)) return new(url, null);
		return new(url, $"{url.TrimEnd('/')}/api/v1/endpoints/{Uri.EscapeDataString(endpointKey)}/health/badge.svg");
	}
}

/// <summary>The app's release version.</summary>
public sealed record AppVersion(string Version)
{
	public static readonly AppVersion Current = new(
		typeof(AppVersion).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion
			// The SDK appends "+<commit>".
			.Split('+')[0]);
}
