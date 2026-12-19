using System.Net;
using System.Net.Http.Json;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class OpenEndedApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;

	private sealed record Setup(Guid WishlistId, Guid ItemId, HttpClient Owner)
	{
		public string Bought => $"/api/wishlists/{WishlistId}/items/{ItemId}/bought";
		public string GroupGifts => $"/api/wishlists/{WishlistId}/items/{ItemId}/group-gifts";
		public string Edit => $"/api/wishlists/mine/items/{ItemId}";
	}

	private static ItemRequest GiftCard(int? quantity = null, bool? openEnded = true) =>
		new("Gift card", null, 25m, null, false, quantity, GoodForGroupGift: true, OpenEnded: openEnded);

	private async Task<Setup> OwnerAddsAsync(ItemRequest item) {
		var (_, owner) = await app.JoinAsync("Ada");
		var wishlistId = (await owner.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var response = await owner.PostAsJsonAsync("/api/wishlists/mine/items", item, Ct);
		Assert.Equal(HttpStatusCode.Created, response.StatusCode);
		var added = await response.Content.ReadFromJsonAsync<OwnItem>(Ct);
		return new Setup(wishlistId, added!.Id, owner);
	}

	private async Task<GiftItem> SeenByAsync(HttpClient client, Setup setup) =>
		Assert.Single((await client.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{setup.WishlistId}", Ct))!.Items);

	private async Task<OwnItem> EditAsync(Setup setup, ItemRequest item) {
		var response = await setup.Owner.PutAsJsonAsync(setup.Edit, item, Ct);
		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		return (await response.Content.ReadFromJsonAsync<OwnItem>(Ct))!;
	}

	private static async Task MarkAsync(HttpClient client, Setup setup, int times = 1) {
		for (var i = 0; i < times; i++) {
			Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsync(setup.Bought, null, Ct)).StatusCode);
		}
	}

	[Fact]
	public async Task Gift_givers_take_more_copies_of_an_open_ended_item_than_its_stored_quantity() {
		var setup = await OwnerAddsAsync(GiftCard(quantity: 1));
		var (bobId, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");

		await MarkAsync(bob, setup, times: 3);
		await MarkAsync(cy, setup);

		var item = await SeenByAsync(cy, setup);
		Assert.True(item.OpenEnded);
		Assert.Equal(4, item.Copies.Count);
		Assert.Equal(3, item.Copies.Count(x => x.Givers.Single().Id == bobId));
	}

	[Fact]
	public async Task Gift_givers_start_and_chip_in_on_group_gifts_on_an_open_ended_item() {
		var setup = await OwnerAddsAsync(GiftCard());
		var (_, bob) = await app.JoinAsync("Bob");
		var (cyId, cy) = await app.JoinAsync("Cy");
		var (deeId, dee) = await app.JoinAsync("Dee");
		await MarkAsync(bob, setup);

		Assert.Equal(HttpStatusCode.NoContent, (await cy.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(), Ct)).StatusCode);
		var groupGiftId = (await SeenByAsync(dee, setup)).Copies.Single(x => x.GroupGiftId is not null).GroupGiftId;
		Assert.Equal(HttpStatusCode.NoContent, (await dee.PutAsync($"{setup.GroupGifts}/{groupGiftId}", null, Ct)).StatusCode);

		var gift = (await SeenByAsync(bob, setup)).Copies.Single(x => x.GroupGiftId is not null);
		Assert.Equal([cyId, deeId], gift.Givers.Select(x => x.Id));
		Assert.Equal(HttpStatusCode.NoContent, (await dee.DeleteAsync($"{setup.GroupGifts}/{groupGiftId}", Ct)).StatusCode);
	}

	[Fact]
	public async Task The_api_refuses_a_gift_givers_100th_copy_of_one_item() {
		var setup = await OwnerAddsAsync(GiftCard());
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		Assert.Equal(HttpStatusCode.NoContent, (await cy.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(), Ct)).StatusCode);
		var groupGiftId = (await SeenByAsync(bob, setup)).Copies.Single().GroupGiftId;
		await MarkAsync(bob, setup, times: 98);
		Assert.Equal(HttpStatusCode.NoContent, (await bob.PutAsync($"{setup.GroupGifts}/{groupGiftId}", null, Ct)).StatusCode);

		Assert.Equal(HttpStatusCode.Forbidden, (await bob.PutAsync(setup.Bought, null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Forbidden, (await bob.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(), Ct)).StatusCode);
		Assert.Equal(99, (await SeenByAsync(cy, setup)).Copies.Count);
		await MarkAsync(cy, setup);
	}

	[Fact]
	public async Task Turning_open_ended_off_brings_the_quantity_back_at_the_copies_taken() {
		var setup = await OwnerAddsAsync(GiftCard(quantity: 1));
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await MarkAsync(bob, setup, times: 2);
		await MarkAsync(cy, setup);

		var item = await EditAsync(setup, GiftCard(quantity: null, openEnded: false));

		Assert.Equal((false, 3), (item.OpenEnded, item.Quantity));
		Assert.Equal(HttpStatusCode.Conflict, (await cy.PutAsync(setup.Bought, null, Ct)).StatusCode);
		var bobs = await bob.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct);
		Assert.All(bobs!, x => Assert.False(x.OwnerWantsFewer));
	}

	[Fact]
	public async Task Turning_open_ended_off_with_a_lower_quantity_tells_the_holders_of_the_extras() {
		var setup = await OwnerAddsAsync(GiftCard());
		var (_, bob) = await app.JoinAsync("Bob");
		await MarkAsync(bob, setup, times: 3);

		var item = await EditAsync(setup, GiftCard(quantity: 2, openEnded: false));

		Assert.Equal(2, item.Quantity);
		var bobs = await bob.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct);
		Assert.Equal([false, false, true], bobs!.Select(x => x.OwnerWantsFewer));
	}

	[Fact]
	public async Task Turning_open_ended_off_before_anyone_takes_a_copy_brings_back_one() {
		var setup = await OwnerAddsAsync(GiftCard(quantity: 5));

		var item = await EditAsync(setup, GiftCard(quantity: null, openEnded: false));

		Assert.Equal(1, item.Quantity);
	}

	[Fact]
	public async Task Turning_open_ended_off_with_a_higher_quantity_keeps_the_owners_quantity() {
		var setup = await OwnerAddsAsync(GiftCard());
		var (_, bob) = await app.JoinAsync("Bob");
		await MarkAsync(bob, setup, times: 2);

		var item = await EditAsync(setup, GiftCard(quantity: 5, openEnded: false));

		Assert.Equal(5, item.Quantity);
	}

	[Fact]
	public async Task Making_a_taken_item_open_ended_keeps_its_copies_and_makes_another_available() {
		var setup = await OwnerAddsAsync(GiftCard(quantity: 1, openEnded: false));
		var (bobId, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await MarkAsync(bob, setup);
		Assert.Equal(HttpStatusCode.Conflict, (await cy.PutAsync(setup.Bought, null, Ct)).StatusCode);

		await EditAsync(setup, GiftCard(quantity: 1, openEnded: true));

		await MarkAsync(cy, setup);
		var item = await SeenByAsync(bob, setup);
		Assert.Equal(2, item.Copies.Count);
		Assert.Equal(bobId, item.Copies[0].Givers.Single().Id);
	}

	[Fact]
	public async Task What_im_buying_never_marks_a_copy_of_an_open_ended_item_as_extra() {
		var setup = await OwnerAddsAsync(GiftCard(quantity: 1));
		var (_, bob) = await app.JoinAsync("Bob");
		await MarkAsync(bob, setup, times: 3);

		var bobs = await bob.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct);

		Assert.Equal(3, bobs!.Count);
		Assert.All(bobs, x => Assert.False(x.OwnerWantsFewer));
	}

	[Fact]
	public async Task The_owner_sees_the_flag_but_never_the_copies() {
		var setup = await OwnerAddsAsync(GiftCard());
		var (bobId, bob) = await app.JoinAsync("Bob");
		await MarkAsync(bob, setup, times: 2);

		var item = Assert.Single((await setup.Owner.GetFromJsonAsync<OwnWishlist>("/api/wishlists/mine", Ct))!.Items);
		Assert.True(item.OpenEnded);

		var raw = await setup.Owner.GetStringAsync("/api/wishlists/mine", Ct);
		Assert.DoesNotContain(bobId.ToString(), raw);
		Assert.DoesNotContain("copies", raw, StringComparison.OrdinalIgnoreCase);
	}

	[Fact]
	public async Task An_edit_without_the_flag_keeps_the_item_open_ended() {
		var setup = await OwnerAddsAsync(GiftCard());

		var item = await EditAsync(setup, GiftCard(quantity: 1, openEnded: null));

		Assert.True(item.OpenEnded);
	}

	[Fact]
	public async Task Validation_ignores_the_quantity_of_an_open_ended_item() {
		var setup = await OwnerAddsAsync(GiftCard(quantity: 0));

		var item = await EditAsync(setup, GiftCard(quantity: 500));

		Assert.True(item.OpenEnded);
		Assert.Equal(HttpStatusCode.BadRequest, (await setup.Owner.PutAsJsonAsync(setup.Edit, GiftCard(quantity: 500, openEnded: false), Ct)).StatusCode);
	}

	[Fact]
	public async Task Import_adds_open_ended_items() {
		var (_, owner) = await app.JoinAsync("Ada");

		var response = await owner.PostAsJsonAsync("/api/wishlists/mine/items/import", new ImportRequest([GiftCard()]), Ct);

		var result = await response.Content.ReadFromJsonAsync<ImportResult>(Ct);
		Assert.True(Assert.Single(result!.Added).OpenEnded);
	}
}
