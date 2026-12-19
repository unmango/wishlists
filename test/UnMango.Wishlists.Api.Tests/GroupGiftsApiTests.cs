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

	private static string ShareUrl(Setup setup, Guid groupGiftId) => $"{setup.GroupGifts}/{groupGiftId}/share";

	private static Task<HttpResponseMessage> SetShareAsync(HttpClient client, Setup setup, Guid groupGiftId, decimal? share) =>
		client.PutAsJsonAsync(ShareUrl(setup, groupGiftId), new SetShare(share), Ct);

	/// <summary>Bob starts a group gift on the item and Cy chips in. Dee stays out of it.</summary>
	private async Task<(Guid GroupGiftId, (Guid Id, HttpClient Client) Bob, (Guid Id, HttpClient Client) Cy, HttpClient Dee)> GroupGiftAsync(Setup setup) {
		var bob = await app.JoinAsync("Bob");
		var cy = await app.JoinAsync("Cy");
		var (_, dee) = await app.JoinAsync("Dee");
		await StartAsync(bob.Client, setup);
		var groupGiftId = (await SeenByAsync(dee, setup)).Copies.Single(x => x.GroupGiftId is not null).GroupGiftId!.Value;
		await cy.Client.PutAsync($"{setup.GroupGifts}/{groupGiftId}", null, Ct);
		return (groupGiftId, bob, cy, dee);
	}

	private async Task<decimal?[]> SharesSeenByAsync(HttpClient client, Setup setup) =>
		(await SeenByAsync(client, setup)).Copies.SelectMany(x => x.Givers).Select(x => x.Share).ToArray();

	/// <summary>The caller's share in their only purchase on "What I'm buying".</summary>
	private static async Task<decimal?> MyShareAsync(HttpClient client) =>
		Assert.Single((await client.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct))!).Share;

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

	[Fact]
	public async Task Gift_givers_in_a_group_gift_set_change_and_clear_their_own_share() {
		var setup = await OwnerWantsAsync(quantity: 1, goodForGroupGift: true);
		var (groupGiftId, bob, cy, dee) = await GroupGiftAsync(setup);

		Assert.Equal([null, null], await SharesSeenByAsync(dee, setup));
		Assert.Equal(HttpStatusCode.NoContent, (await SetShareAsync(bob.Client, setup, groupGiftId, 20m)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent, (await SetShareAsync(cy.Client, setup, groupGiftId, 15.5m)).StatusCode);
		Assert.Equal([20m, 15.5m], await SharesSeenByAsync(dee, setup));
		Assert.Equal([20m, 15.5m], await SharesSeenByAsync(bob.Client, setup));

		await SetShareAsync(bob.Client, setup, groupGiftId, 25m);
		Assert.Equal(HttpStatusCode.NoContent, (await SetShareAsync(bob.Client, setup, groupGiftId, 25m)).StatusCode);
		Assert.Equal([25m, 15.5m], await SharesSeenByAsync(dee, setup));

		Assert.Equal(HttpStatusCode.NoContent, (await SetShareAsync(bob.Client, setup, groupGiftId, null)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent, (await SetShareAsync(bob.Client, setup, groupGiftId, null)).StatusCode);
		Assert.Equal([null, 15.5m], await SharesSeenByAsync(dee, setup));
	}

	[Fact]
	public async Task What_im_buying_shows_my_own_share_in_my_group_gift() {
		var setup = await OwnerWantsAsync(quantity: 1, goodForGroupGift: true);
		var (groupGiftId, bob, cy, _) = await GroupGiftAsync(setup);

		Assert.Null(await MyShareAsync(bob.Client));
		await SetShareAsync(bob.Client, setup, groupGiftId, 20m);
		await SetShareAsync(cy.Client, setup, groupGiftId, 15.5m);
		Assert.Equal(20m, await MyShareAsync(bob.Client));
		Assert.Equal(15.5m, await MyShareAsync(cy.Client));

		await SetShareAsync(bob.Client, setup, groupGiftId, 25m);
		Assert.Equal(25m, await MyShareAsync(bob.Client));
		await SetShareAsync(bob.Client, setup, groupGiftId, null);
		Assert.Null(await MyShareAsync(bob.Client));
	}

	[Theory]
	[InlineData("0")]
	[InlineData("-5")]
	[InlineData("10.005")]
	[InlineData("10.001")]
	public async Task A_share_must_be_more_than_zero_with_at_most_two_decimals(string amount) {
		var setup = await OwnerWantsAsync(quantity: 1);
		var (groupGiftId, bob, _, dee) = await GroupGiftAsync(setup);

		var response = await SetShareAsync(bob.Client, setup, groupGiftId, decimal.Parse(amount));

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
		Assert.Equal([null, null], await SharesSeenByAsync(dee, setup));
	}

	[Fact]
	public async Task Only_gift_givers_in_the_group_gift_may_set_a_share_on_it() {
		var setup = await OwnerWantsAsync(quantity: 2);
		var (groupGiftId, _, _, dee) = await GroupGiftAsync(setup);
		var other = await OwnerWantsAsync(quantity: 1);

		Assert.Equal(HttpStatusCode.Forbidden, (await SetShareAsync(dee, setup, groupGiftId, 10m)).StatusCode);
		Assert.Equal(HttpStatusCode.Forbidden, (await SetShareAsync(setup.Owner, setup, groupGiftId, 10m)).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await SetShareAsync(dee, setup, Guid.CreateVersion7(), 10m)).StatusCode);
		var (_, otherGiver) = await app.JoinAsync("Eve");
		var otherItem = await setup.Owner.PostAsJsonAsync("/api/wishlists/mine/items", new ItemRequest("Puzzle", null, null, null, false), Ct);
		var elsewhere = setup with { ItemId = (await otherItem.Content.ReadFromJsonAsync<OwnItem>(Ct))!.Id };
		Assert.Equal(HttpStatusCode.Conflict, (await SetShareAsync(otherGiver, elsewhere, groupGiftId, 10m)).StatusCode);
		Assert.Equal(HttpStatusCode.NotFound, (await SetShareAsync(dee, other with { ItemId = setup.ItemId }, groupGiftId, 10m)).StatusCode);
	}

	[Fact]
	public async Task The_owner_never_sees_the_shares() {
		var setup = await OwnerWantsAsync(quantity: 1);
		var (groupGiftId, bob, _, _) = await GroupGiftAsync(setup);
		await SetShareAsync(bob.Client, setup, groupGiftId, 12.34m);

		var raw = await setup.Owner.GetStringAsync("/api/wishlists/mine", Ct);
		Assert.DoesNotContain("share", raw, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("12.34", raw);
		var byId = await setup.Owner.GetAsync($"/api/wishlists/{setup.WishlistId}", Ct);
		Assert.Equal(HttpStatusCode.Redirect, byId.StatusCode);
		Assert.DoesNotContain("12.34", await byId.Content.ReadAsStringAsync(Ct));
	}

	[Fact]
	public async Task Leaving_a_group_gift_drops_the_leavers_share() {
		var setup = await OwnerWantsAsync(quantity: 1);
		var (groupGiftId, bob, cy, dee) = await GroupGiftAsync(setup);
		var groupGift = $"{setup.GroupGifts}/{groupGiftId}";
		await SetShareAsync(bob.Client, setup, groupGiftId, 20m);
		await SetShareAsync(cy.Client, setup, groupGiftId, 10m);

		await cy.Client.DeleteAsync(groupGift, Ct);
		Assert.Equal([20m], await SharesSeenByAsync(dee, setup));
		await cy.Client.PutAsync(groupGift, null, Ct);
		Assert.Equal([20m, null], await SharesSeenByAsync(dee, setup));

		// The last gift-giver to leave it takes the copy and its shares away together.
		await bob.Client.DeleteAsync(groupGift, Ct);
		await cy.Client.DeleteAsync(groupGift, Ct);
		await StartAsync(bob.Client, setup);
		Assert.Equal([null], await SharesSeenByAsync(dee, setup));
	}

	[Fact]
	public async Task Opening_my_copy_to_others_starts_the_group_gift_with_no_share() {
		var setup = await OwnerWantsAsync(quantity: 1);
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await bob.PutAsync(setup.Bought, null, Ct);

		await StartAsync(bob, setup, fromMine: true);

		Assert.Equal([null], await SharesSeenByAsync(cy, setup));
	}

	[Fact]
	public async Task A_copy_past_the_owners_quantity_keeps_its_shares() {
		var setup = await OwnerWantsAsync(quantity: 2);
		var (_, eve) = await app.JoinAsync("Eve");
		await eve.PutAsync(setup.Bought, null, Ct);
		var (groupGiftId, bob, _, dee) = await GroupGiftAsync(setup);
		await SetShareAsync(bob.Client, setup, groupGiftId, 30m);

		await setup.Owner.PutAsJsonAsync(
			$"/api/wishlists/mine/items/{setup.ItemId}",
			new ItemRequest("Board game", null, 60m, null, false, Quantity: 1),
			Ct);

		Assert.Equal([null, 30m, null], await SharesSeenByAsync(dee, setup));
	}
}
