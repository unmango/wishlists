namespace UnMango.Wishlists.Api.Domain;

// Bought marks have their own stream so reading a wishlist for its owner never loads them.
public sealed record PurchasesOpened(Guid PurchasesId, Guid WishlistId);

/// <summary>
/// A gift-giver took one copy of the item for themselves. Marking again takes another copy.
/// Releases before quantities stored at most one per item, so each of those rebuilds as the item's only copy.
/// </summary>
public sealed record ItemMarkedBought(Guid ItemId, Guid BuyerId);

/// <summary>A gift-giver gave back one copy they took for themselves.</summary>
public sealed record ItemUnmarked(Guid ItemId, Guid BuyerId);

/// <summary>A gift-giver took one copy of the item for a group gift that others may chip in on.</summary>
public sealed record GroupGiftStarted(Guid ItemId, Guid GroupGiftId, Guid MemberId);

public sealed record ChippedIn(Guid GroupGiftId, Guid MemberId);

/// <summary>A gift-giver left a group gift. Once the last gift-giver leaves it, the copy is free again.</summary>
public sealed record LeftGroupGift(Guid GroupGiftId, Guid MemberId);

/// <summary>A gift-giver in a group gift set what they put in, or cleared their share with a null <paramref name="Share" />.</summary>
public sealed record ShareSet(Guid GroupGiftId, Guid MemberId, decimal? Share);

/// <summary>
/// A gift-giver set what they're getting on a copy they took, or cleared it with a null <paramref name="Note" />.
/// A group gift's copy has a <paramref name="GroupGiftId" />. Otherwise <paramref name="Copy" /> counts the member's own
/// copies of the item from zero, in the order they took them.
/// </summary>
public sealed record BuyingNoteSet(Guid ItemId, Guid MemberId, Guid? GroupGiftId, int Copy, string? Note);

/// <summary>One taken copy of an item: one gift-giver's, or a group gift's when it has a <paramref name="GroupGiftId" />.</summary>
/// <param name="Shares">Each gift-giver's share in a group gift, for those who set one.</param>
/// <param name="BuyingNote">What the gift-givers on this copy are getting. The API never shows it to the owner.</param>
public sealed record TakenCopy(
	Guid ItemId,
	Guid? GroupGiftId,
	IReadOnlyList<Guid> MemberIds,
	IReadOnlyDictionary<Guid, decimal>? Shares = null,
	string? BuyingNote = null)
{
	public bool IsSoloOf(Guid memberId) => GroupGiftId is null && MemberIds.Contains(memberId);

	public decimal? ShareOf(Guid memberId) => Shares?.TryGetValue(memberId, out var share) == true ? share : null;

	public TakenCopy WithShare(Guid memberId, decimal? share) {
		var shares = (Shares ?? new Dictionary<Guid, decimal>()).Where(x => x.Key != memberId).ToDictionary();
		if (share is { } set) shares[memberId] = set;
		return this with { Shares = shares };
	}

	/// <summary>Takes the member and their share out of the copy.</summary>
	public TakenCopy Without(Guid memberId) =>
		WithShare(memberId, null) with { MemberIds = MemberIds.Where(x => x != memberId).ToList() };
}

public sealed record PurchasesView(Guid Id, Guid WishlistId, IReadOnlyList<TakenCopy> Copies)
{
	public IEnumerable<TakenCopy> CopiesOf(Guid itemId) => Copies.Where(x => x.ItemId == itemId);

	/// <summary>Whether the item has a copy nobody took yet. An open-ended item always has one.</summary>
	public bool HasFreeCopy(WishlistItem item) => item.OpenEnded || CopiesOf(item.Id).Count() < item.Quantity;

	/// <summary>How many copies of the item the member holds, alone or in group gifts.</summary>
	public int CopiesHeldBy(Guid itemId, Guid memberId) => CopiesOf(itemId).Count(x => x.MemberIds.Contains(memberId));

	public bool HoldsSolo(Guid itemId, Guid memberId) => CopiesOf(itemId).Any(x => x.IsSoloOf(memberId));

	public TakenCopy? GroupGift(Guid groupGiftId) => Copies.FirstOrDefault(x => x.GroupGiftId == groupGiftId);

	/// <summary>The member's own copies of the item, in the order they took them.</summary>
	public IEnumerable<TakenCopy> SolosOf(Guid itemId, Guid memberId) => CopiesOf(itemId).Where(x => x.IsSoloOf(memberId));

	/// <summary>The copy a buying note names, or null when that copy is gone.</summary>
	public TakenCopy? CopyForNote(Guid itemId, Guid memberId, Guid? groupGiftId, int copy) =>
		groupGiftId is { } id ? GroupGift(id) is { } gift && gift.ItemId == itemId ? gift : null
		: SolosOf(itemId, memberId).ElementAtOrDefault(copy);

	/// <summary>
	/// The events that give back the member's own copy number <paramref name="copy" />, or null when they hold no such copy.
	/// <see cref="ItemUnmarked" /> always takes the member's first copy, so later buying notes follow up to keep each
	/// remaining copy's note.
	/// </summary>
	public object[]? Unmark(Guid itemId, Guid memberId, int copy) {
		var solos = SolosOf(itemId, memberId).ToList();
		if (copy < 0 || copy >= solos.Count) return null;
		var kept = solos.Where((_, i) => i != copy).ToList();
		return [
			new ItemUnmarked(itemId, memberId),
			..kept
				.Select((x, i) => (Note: x.BuyingNote, Shifted: solos[i + 1].BuyingNote, Copy: i))
				.Where(x => x.Note != x.Shifted)
				.Select(x => new BuyingNoteSet(itemId, memberId, null, x.Copy, x.Note)),
		];
	}

	public static PurchasesView Create(PurchasesOpened e) => new(e.PurchasesId, e.WishlistId, []);

	public PurchasesView Apply(ItemMarkedBought e) => this with { Copies = [..Copies, new(e.ItemId, null, [e.BuyerId])] };

	public PurchasesView Apply(ItemUnmarked e) =>
		Without(Copies.FirstOrDefault(x => x.ItemId == e.ItemId && x.IsSoloOf(e.BuyerId)));

	public PurchasesView Apply(GroupGiftStarted e) =>
		this with { Copies = [..Copies, new(e.ItemId, e.GroupGiftId, [e.MemberId])] };

	public PurchasesView Apply(ChippedIn e) => this with {
		Copies = Copies.Select(x => x.GroupGiftId == e.GroupGiftId ? x with { MemberIds = [..x.MemberIds, e.MemberId] } : x).ToList(),
	};

	public PurchasesView Apply(LeftGroupGift e) {
		if (GroupGift(e.GroupGiftId) is not { } gift) return this;
		var left = gift.Without(e.MemberId);
		return left.MemberIds.Count == 0 ? Without(gift) : Replace(gift, left);
	}

	public PurchasesView Apply(ShareSet e) =>
		GroupGift(e.GroupGiftId) is { } gift ? Replace(gift, gift.WithShare(e.MemberId, e.Share)) : this;

	public PurchasesView Apply(BuyingNoteSet e) =>
		CopyForNote(e.ItemId, e.MemberId, e.GroupGiftId, e.Copy) is { } copy ? Replace(copy, copy with { BuyingNote = e.Note }) : this;

	private PurchasesView Replace(TakenCopy copy, TakenCopy replacement) =>
		this with { Copies = Copies.Select(x => ReferenceEquals(x, copy) ? replacement : x).ToList() };

	private PurchasesView Without(TakenCopy? copy) =>
		copy is null ? this : this with { Copies = Copies.Where(x => !ReferenceEquals(x, copy)).ToList() };
}
