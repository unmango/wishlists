using System.Net;
using System.Net.Http.Json;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class GroupGiftsApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;

	private sealed record Setup(Guid WishlistId, Guid ItemId, HttpClient Owner)
	{
		public string Bought => $"/api/wishlists/{WishlistId}/items/{ItemId}/bought";
		public string GroupGifts => $"/api/wishlists/{WishlistId}/items/{ItemId}/group-gifts";
	}

	private async Task<Setup> OwnerWantsAsync(int quantity, bool goodForGroupGift = false) {
		var (_, owner) = await app.JoinAsync("Ada");
		var wishlistId = (await owner.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var response = await owner.PostAsJsonAsync(
			"/api/wishlists/mine/items",
			new ItemRequest("Board game", null, 60m, null, false, quantity, goodForGroupGift),
			Ct);
		var item = await response.Content.ReadFromJsonAsync<OwnItem>(Ct);
		return new Setup(wishlistId, item!.Id, owner);
	}

	private async Task<GiftItem> SeenByAsync(HttpClient client, Setup setup) =>
		Assert.Single((await client.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{setup.WishlistId}", Ct))!.Items);

	private static async Task StartAsync(HttpClient client, Setup setup, bool fromMine = false) {
		var response = await client.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(fromMine), Ct);
		Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
	}

	[Fact]
	public async Task Gift_givers_take_copies_until_none_are_free() {
		var setup = await OwnerWantsAsync(quantity: 2);
		var (bobId, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");

		Assert.Equal(HttpStatusCode.NoContent, (await bob.PutAsync(setup.Bought, null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent, (await bob.PutAsync(setup.Bought, null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await cy.PutAsync(setup.Bought, null, Ct)).StatusCode);

		var item = await SeenByAsync(cy, setup);
		Assert.Equal(2, item.Quantity);
		Assert.All(item.Copies, x => Assert.Equal(bobId, Assert.Single(x.Givers).Id));
		Assert.Equal(2, item.Copies.Count);

		await bob.DeleteAsync(setup.Bought, Ct);
		Assert.Equal(HttpStatusCode.NoContent, (await cy.PutAsync(setup.Bought, null, Ct)).StatusCode);
	}

	[Fact]
	public async Task A_group_gift_keeps_its_copy_taken_until_the_last_gift_giver_leaves_it() {
		var setup = await OwnerWantsAsync(quantity: 1, goodForGroupGift: true);
		var (bobId, bob) = await app.JoinAsync("Bob");
		var (cyId, cy) = await app.JoinAsync("Cy");
		var (_, dee) = await app.JoinAsync("Dee");

		await StartAsync(bob, setup);
		var groupGiftId = Assert.Single((await SeenByAsync(dee, setup)).Copies).GroupGiftId!.Value;
		var groupGift = $"{setup.GroupGifts}/{groupGiftId}";

		Assert.Equal(HttpStatusCode.NoContent, (await cy.PutAsync(groupGift, null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent, (await cy.PutAsync(groupGift, null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await dee.PutAsync(setup.Bought, null, Ct)).StatusCode);
		var seen = await SeenByAsync(dee, setup);
		Assert.True(seen.GoodForGroupGift);
		Assert.Equal([bobId, cyId], Assert.Single(seen.Copies).Givers.Select(x => x.Id));

		// Whoever started it may leave it too.
		await bob.DeleteAsync(groupGift, Ct);
		Assert.Equal([cyId], Assert.Single((await SeenByAsync(dee, setup)).Copies).Givers.Select(x => x.Id));

		await cy.DeleteAsync(groupGift, Ct);
		Assert.Empty((await SeenByAsync(dee, setup)).Copies);
		Assert.Equal(HttpStatusCode.NoContent, (await dee.PutAsync(setup.Bought, null, Ct)).StatusCode);
	}

	[Fact]
	public async Task Opening_my_copy_to_others_turns_it_into_a_group_gift() {
		var setup = await OwnerWantsAsync(quantity: 1);
		var (bobId, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");

		Assert.Equal(HttpStatusCode.Conflict, (await bob.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(FromMine: true), Ct)).StatusCode);
		await bob.PutAsync(setup.Bought, null, Ct);
		await StartAsync(bob, setup, fromMine: true);

		var copy = Assert.Single((await SeenByAsync(cy, setup)).Copies);
		Assert.NotNull(copy.GroupGiftId);
		Assert.Equal(bobId, Assert.Single(copy.Givers).Id);
		Assert.Equal(HttpStatusCode.Conflict, (await cy.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(), Ct)).StatusCode);
	}

	[Fact]
	public async Task The_owner_sees_their_quantity_and_flag_but_never_the_copies() {
		var setup = await OwnerWantsAsync(quantity: 3, goodForGroupGift: true);
		var (bobId, bob) = await app.JoinAsync("Bob");
		await bob.PutAsync(setup.Bought, null, Ct);
		await StartAsync(bob, setup);

		var item = Assert.Single((await setup.Owner.GetFromJsonAsync<OwnWishlist>("/api/wishlists/mine", Ct))!.Items);
		Assert.Equal((3, true), (item.Quantity, item.GoodForGroupGift));

		var raw = await setup.Owner.GetStringAsync("/api/wishlists/mine", Ct);
		Assert.DoesNotContain(bobId.ToString(), raw);
		Assert.DoesNotContain("copies", raw, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("givers", raw, StringComparison.OrdinalIgnoreCase);

		var groupGift = await setup.Owner.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(), Ct);
		Assert.Equal(HttpStatusCode.Forbidden, groupGift.StatusCode);
	}

	[Fact]
	public async Task What_im_buying_lists_my_copies_and_the_others_in_my_group_gifts() {
		var setup = await OwnerWantsAsync(quantity: 2);
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await bob.PutAsync(setup.Bought, null, Ct);
		await StartAsync(bob, setup);
		var groupGiftId = (await SeenByAsync(cy, setup)).Copies.Single(x => x.GroupGiftId is not null).GroupGiftId;
		await cy.PutAsync($"{setup.GroupGifts}/{groupGiftId}", null, Ct);

		var bobs = await bob.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct);
		var cys = await cy.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct);

		Assert.Equal(2, bobs!.Count);
		Assert.Contains(bobs, x => x.GroupGiftId is null && x.Others.Count == 0);
		Assert.Contains(bobs, x => x.GroupGiftId == groupGiftId && x.Others.SequenceEqual(["Cy Test"]));
		Assert.Equal(["Bob Test"], Assert.Single(cys!).Others);
		Assert.All(bobs, x => Assert.False(x.OwnerWantsFewer));
	}

	[Fact]
	public async Task Lowering_the_quantity_tells_the_holders_of_the_extra_copies_the_owner_wants_fewer() {
		var setup = await OwnerWantsAsync(quantity: 3);
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await cy.PutAsync(setup.Bought, null, Ct);
		await bob.PutAsync(setup.Bought, null, Ct);
		await bob.PutAsync(setup.Bought, null, Ct);

		await setup.Owner.PutAsJsonAsync(
			$"/api/wishlists/mine/items/{setup.ItemId}",
			new ItemRequest("Board game", null, 60m, null, false, Quantity: 2),
			Ct);

		var bobs = await bob.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct);
		var cys = await cy.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct);
		Assert.Equal([false, true], bobs!.Select(x => x.OwnerWantsFewer));
		Assert.False(Assert.Single(cys!).OwnerWantsFewer);
		Assert.Equal(3, (await SeenByAsync(bob, setup)).Copies.Count);
	}

	[Fact]
	public async Task An_edit_without_a_quantity_keeps_the_items_quantity() {
		var setup = await OwnerWantsAsync(quantity: 3, goodForGroupGift: true);

		var edited = await setup.Owner.PutAsJsonAsync(
			$"/api/wishlists/mine/items/{setup.ItemId}",
			new { name = "Board game", reallyWant = false },
			Ct);

		var item = await edited.Content.ReadFromJsonAsync<OwnItem>(Ct);
		Assert.Equal((3, true), (item!.Quantity, item.GoodForGroupGift));
	}
}
