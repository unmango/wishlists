using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class BuyingNotesApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;

	private sealed record Setup(Guid WishlistId, Guid ItemId, HttpClient Owner)
	{
		public string Bought => $"/api/wishlists/{WishlistId}/items/{ItemId}/bought";
		public string SoloNote => $"{Bought}/buying-note";
		public string GroupGifts => $"/api/wishlists/{WishlistId}/items/{ItemId}/group-gifts";
		public string GroupNote(Guid groupGiftId) => $"{GroupGifts}/{groupGiftId}/buying-note";
	}

	private async Task<Setup> OwnerWantsAsync(int quantity = 1) {
		var (_, owner) = await app.JoinAsync("Ada");
		var wishlistId = (await owner.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var response = await owner.PostAsJsonAsync(
			"/api/wishlists/mine/items",
			new ItemRequest("Any of these three books", null, null, null, false, quantity, GoodForGroupGift: true),
			Ct);
		var item = await response.Content.ReadFromJsonAsync<OwnItem>(Ct);
		return new Setup(wishlistId, item!.Id, owner);
	}

	private async Task<string?[]> NotesSeenByAsync(HttpClient client, Setup setup) =>
		Assert.Single((await client.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{setup.WishlistId}", Ct))!.Items)
			.Copies.Select(x => x.BuyingNote).ToArray();

	private static async Task<HttpStatusCode> SetSoloAsync(HttpClient client, Setup setup, string? note, int copy = 0) =>
		(await client.PutAsJsonAsync(setup.SoloNote, new SetBuyingNote(note, copy), Ct)).StatusCode;

	private static async Task MarkAsync(HttpClient client, Setup setup, string? note = null) {
		var response = await client.PutAsJsonAsync(setup.Bought, new MarkBought(note), Ct);
		Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
	}

	[Fact]
	public async Task Marking_bought_with_a_buying_note_shows_it_to_other_gift_givers() {
		var setup = await OwnerWantsAsync();
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");

		await MarkAsync(bob, setup, "  The second book  ");

		Assert.Equal(["The second book"], await NotesSeenByAsync(cy, setup));
	}

	[Fact]
	public async Task The_holder_sets_changes_and_clears_a_solo_buying_note() {
		var setup = await OwnerWantsAsync();
		var (_, bob) = await app.JoinAsync("Bob");
		await bob.PutAsync(setup.Bought, null, Ct);

		Assert.Equal(HttpStatusCode.NoContent, await SetSoloAsync(bob, setup, "Book one"));
		Assert.Equal(["Book one"], await NotesSeenByAsync(bob, setup));
		Assert.Equal(HttpStatusCode.NoContent, await SetSoloAsync(bob, setup, "Book two"));
		Assert.Equal(["Book two"], await NotesSeenByAsync(bob, setup));
		Assert.Equal(HttpStatusCode.NoContent, await SetSoloAsync(bob, setup, "   "));
		Assert.Equal([null], await NotesSeenByAsync(bob, setup));
	}

	[Fact]
	public async Task A_buying_note_over_the_limit_returns_a_validation_problem() {
		var setup = await OwnerWantsAsync();
		var (_, bob) = await app.JoinAsync("Bob");
		await bob.PutAsync(setup.Bought, null, Ct);
		var tooLong = new string('a', 201);

		var problem = await bob.PutAsJsonAsync(setup.SoloNote, new SetBuyingNote(tooLong), Ct);
		Assert.Equal(HttpStatusCode.BadRequest, problem.StatusCode);
		Assert.Contains("buyingNote", (await problem.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(Ct))!.Errors.Keys);
		Assert.Equal(HttpStatusCode.BadRequest, (await bob.PutAsJsonAsync(setup.Bought, new MarkBought(tooLong), Ct)).StatusCode);
		Assert.Equal([null], await NotesSeenByAsync(bob, setup));
	}

	[Fact]
	public async Task Only_the_holder_changes_a_solo_buying_note() {
		var setup = await OwnerWantsAsync();
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await MarkAsync(bob, setup, "Book one");

		Assert.Equal(HttpStatusCode.Forbidden, await SetSoloAsync(cy, setup, "Mine now"));
		Assert.Equal(HttpStatusCode.Forbidden, await SetSoloAsync(setup.Owner, setup, "Peek"));
		Assert.Equal(["Book one"], await NotesSeenByAsync(bob, setup));
	}

	[Fact]
	public async Task Two_copies_of_one_item_hold_two_buying_notes() {
		var setup = await OwnerWantsAsync(quantity: 3);
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await MarkAsync(bob, setup, "Book one");
		await MarkAsync(cy, setup);
		await MarkAsync(bob, setup);

		Assert.Equal(HttpStatusCode.NoContent, await SetSoloAsync(bob, setup, "Book three", copy: 1));
		Assert.Equal(HttpStatusCode.Conflict, await SetSoloAsync(bob, setup, "No such copy", copy: 2));

		Assert.Equal(["Book one", null, "Book three"], await NotesSeenByAsync(cy, setup));
	}

	[Fact]
	public async Task Unmarking_a_solo_copy_clears_its_buying_note() {
		var setup = await OwnerWantsAsync();
		var (_, bob) = await app.JoinAsync("Bob");
		await MarkAsync(bob, setup, "Book one");

		await bob.DeleteAsync(setup.Bought, Ct);
		await bob.PutAsync(setup.Bought, null, Ct);

		Assert.Equal([null], await NotesSeenByAsync(bob, setup));
	}

	[Fact]
	public async Task Unmarking_my_second_copy_keeps_my_first_copy_s_buying_note() {
		var setup = await OwnerWantsAsync(quantity: 3);
		var (_, bob) = await app.JoinAsync("Bob");
		await MarkAsync(bob, setup, "Book one");
		await MarkAsync(bob, setup, "Book two");
		await MarkAsync(bob, setup, "Book three");

		Assert.Equal(HttpStatusCode.NoContent, (await bob.DeleteAsync($"{setup.Bought}?copy=1", Ct)).StatusCode);

		Assert.Equal(["Book one", "Book three"], await NotesSeenByAsync(bob, setup));
		Assert.Equal(HttpStatusCode.Conflict, (await bob.DeleteAsync($"{setup.Bought}?copy=2", Ct)).StatusCode);
	}

	[Fact]
	public async Task Opening_my_copy_to_others_keeps_its_buying_note() {
		var setup = await OwnerWantsAsync(quantity: 2);
		var (_, bob) = await app.JoinAsync("Bob");
		await MarkAsync(bob, setup, "Book one");
		await MarkAsync(bob, setup, "Book two");

		var response = await bob.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(FromMine: true, Copy: 1), Ct);

		Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
		var copies = Assert.Single((await bob.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{setup.WishlistId}", Ct))!.Items).Copies;
		Assert.Equal([(false, "Book one"), (true, "Book two")], copies.Select(x => (x.GroupGiftId is not null, x.BuyingNote)));
	}

	[Fact]
	public async Task Anyone_in_a_group_gift_changes_its_one_buying_note_until_the_last_one_leaves() {
		var setup = await OwnerWantsAsync();
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		var (_, dee) = await app.JoinAsync("Dee");
		await bob.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(), Ct);
		var groupGiftId = (await dee.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{setup.WishlistId}", Ct))!
			.Items.Single().Copies.Single().GroupGiftId!.Value;
		var groupGift = $"{setup.GroupGifts}/{groupGiftId}";
		await cy.PutAsync(groupGift, null, Ct);

		var note = setup.GroupNote(groupGiftId);
		Assert.Equal(HttpStatusCode.NoContent, (await bob.PutAsJsonAsync(note, new SetBuyingNote("All three books"), Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent, (await cy.PutAsJsonAsync(note, new SetBuyingNote("Books one and two"), Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Forbidden, (await dee.PutAsJsonAsync(note, new SetBuyingNote("Not mine"), Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Forbidden, (await setup.Owner.PutAsJsonAsync(note, new SetBuyingNote("Peek"), Ct)).StatusCode);

		// Leaving keeps the note for the gift-givers still in it.
		await bob.DeleteAsync(groupGift, Ct);
		Assert.Equal(["Books one and two"], await NotesSeenByAsync(dee, setup));

		await cy.DeleteAsync(groupGift, Ct);
		await bob.PostAsJsonAsync(setup.GroupGifts, new StartGroupGift(), Ct);
		Assert.Equal([null], await NotesSeenByAsync(dee, setup));
		Assert.Equal(HttpStatusCode.Conflict, (await bob.PutAsJsonAsync(note, new SetBuyingNote("Gone"), Ct)).StatusCode);
	}

	[Fact]
	public async Task What_I_m_buying_shows_my_buying_notes_and_which_copy_holds_each() {
		var setup = await OwnerWantsAsync(quantity: 2);
		var (_, bob) = await app.JoinAsync("Bob");
		await MarkAsync(bob, setup, "Book one");
		await MarkAsync(bob, setup, "Book two");

		var mine = await bob.GetFromJsonAsync<IReadOnlyList<MyPurchase>>("/api/purchases/mine", Ct);

		Assert.Equal([("Book one", 0), ("Book two", 1)], mine!.Select(x => (x.BuyingNote, x.Copy)).ToArray());
	}

	[Fact]
	public async Task Surprise_me_shows_buying_notes_without_their_writers() {
		var setup = await OwnerWantsAsync();
		var (bobId, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await MarkAsync(bob, setup, "Book one");
		await cy.PutAsJsonAsync("/api/me/surprise-me", new ChooseSurpriseMe(true), Ct);

		var copy = Assert.Single(Assert.Single(
			(await cy.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{setup.WishlistId}", Ct))!.Items).Copies);

		Assert.Equal("Book one", copy.BuyingNote);
		Assert.Equal((null, null), (Assert.Single(copy.Givers).Id, copy.Givers[0].Name));
		Assert.DoesNotContain(bobId.ToString(), await cy.GetStringAsync($"/api/wishlists/{setup.WishlistId}", Ct));
	}

	[Fact]
	public async Task The_owner_never_receives_a_buying_note() {
		var setup = await OwnerWantsAsync();
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		await MarkAsync(bob, setup, "Secret solo note");
		var other = await OwnerWantsAsync();
		await cy.PostAsJsonAsync(other.GroupGifts, new StartGroupGift(), Ct);
		var groupGiftId = (await bob.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{other.WishlistId}", Ct))!
			.Items.Single().Copies.Single().GroupGiftId!.Value;
		await cy.PutAsJsonAsync(other.GroupNote(groupGiftId), new SetBuyingNote("Secret group note"), Ct);

		foreach (var (owner, wishlistId) in new[] { (setup.Owner, setup.WishlistId), (other.Owner, other.WishlistId) }) {
			foreach (var path in new[] { $"/api/wishlists/{wishlistId}", "/api/wishlists/mine", "/api/members", "/api/purchases/mine" }) {
				// Asking for their own wishlist by id redirects the owner, so read whatever comes back.
				var body = await (await owner.GetAsync(path, Ct)).Content.ReadAsStringAsync(Ct);
				Assert.DoesNotContain("Secret", body);
				Assert.DoesNotContain("buyingNote", body);
			}
		}
	}
}
