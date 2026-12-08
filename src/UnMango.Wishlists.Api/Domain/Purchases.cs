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

/// <summary>One taken copy of an item: one gift-giver's, or a group gift's when it has a <paramref name="GroupGiftId" />.</summary>
public sealed record TakenCopy(Guid ItemId, Guid? GroupGiftId, IReadOnlyList<Guid> MemberIds)
{
	public bool IsSoloOf(Guid memberId) => GroupGiftId is null && MemberIds.Contains(memberId);
}

public sealed record PurchasesView(Guid Id, Guid WishlistId, IReadOnlyList<TakenCopy> Copies)
{
	public IEnumerable<TakenCopy> CopiesOf(Guid itemId) => Copies.Where(x => x.ItemId == itemId);

	/// <summary>Whether the item has a copy nobody took yet.</summary>
	public bool HasFreeCopy(WishlistItem item) => CopiesOf(item.Id).Count() < item.Quantity;

	public bool HoldsSolo(Guid itemId, Guid memberId) => CopiesOf(itemId).Any(x => x.IsSoloOf(memberId));

	public TakenCopy? GroupGift(Guid groupGiftId) => Copies.FirstOrDefault(x => x.GroupGiftId == groupGiftId);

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
		var left = gift with { MemberIds = gift.MemberIds.Where(x => x != e.MemberId).ToList() };
		return left.MemberIds.Count == 0
			? Without(gift)
			: this with { Copies = Copies.Select(x => x == gift ? left : x).ToList() };
	}

	private PurchasesView Without(TakenCopy? copy) =>
		copy is null ? this : this with { Copies = Copies.Where(x => !ReferenceEquals(x, copy)).ToList() };
}
