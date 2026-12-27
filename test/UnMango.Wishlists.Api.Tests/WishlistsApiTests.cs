using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class WishlistsApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;

	private static ItemRequest Item(string name = "Socks") =>
		new(name, "https://example.com/socks", 12.50m, "Wool, size L", ReallyWant: true);

	[Fact]
	public async Task Api_requires_sign_in() {
		var response = await app.Anonymous().GetAsync("/api/me", Ct);

		Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
	}

	[Fact]
	public async Task First_sign_in_creates_an_untitled_wishlist() {
		var (memberId, client) = await app.JoinAsync("Ada");

		var me = await client.GetFromJsonAsync<Me>("/api/me", Ct);
		var mine = await client.GetFromJsonAsync<OwnWishlist>("/api/wishlists/mine", Ct);

		Assert.Equal(memberId, me!.Id);
		Assert.Equal(me.WishlistId, mine!.Id);
		Assert.Null(mine.Title);
		Assert.Empty(mine.Items);
	}

	[Fact]
	public async Task Members_lists_everyone_with_their_wishlist() {
		var (adaId, ada) = await app.JoinAsync("Ada");
		var (bobId, _) = await app.JoinAsync("Bob");

		var members = await ada.GetFromJsonAsync<List<Member>>("/api/members", Ct);

		Assert.Contains(members!, x => x.Id == adaId);
		Assert.Contains(members!, x => x.Id == bobId);
	}

	[Fact]
	public async Task Owner_can_set_and_clear_the_wishlist_title() {
		var (adaId, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");
		var wishlistId = (await ada.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;

		var titled = await ada.PutAsJsonAsync("/api/wishlists/mine", new RenameWishlist("  Winter wants  "), Ct);
		Assert.Equal("Winter wants", (await titled.Content.ReadFromJsonAsync<OwnWishlist>(Ct))!.Title);
		Assert.Equal("Winter wants", (await bob.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{wishlistId}", Ct))!.Title);
		var members = await bob.GetFromJsonAsync<List<Member>>("/api/members", Ct);
		Assert.Equal("Winter wants", Assert.Single(members!, x => x.Id == adaId).WishlistTitle);

		var cleared = await ada.PutAsJsonAsync("/api/wishlists/mine", new RenameWishlist(null), Ct);
		Assert.Null((await cleared.Content.ReadFromJsonAsync<OwnWishlist>(Ct))!.Title);
		Assert.Null((await bob.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{wishlistId}", Ct))!.Title);
		members = await bob.GetFromJsonAsync<List<Member>>("/api/members", Ct);
		Assert.Null(Assert.Single(members!, x => x.Id == adaId).WishlistTitle);
	}

	[Theory]
	[InlineData(" ")]
	[InlineData("This title has far too many characters for a wishlist title, sadly")]
	public async Task New_titles_need_1_to_60_characters(string title) {
		var (_, ada) = await app.JoinAsync("Ada");

		var response = await ada.PutAsJsonAsync("/api/wishlists/mine", new RenameWishlist(title), Ct);

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
		Assert.Null((await ada.GetFromJsonAsync<OwnWishlist>("/api/wishlists/mine", Ct))!.Title);
	}

	[Fact]
	public async Task Owner_can_save_a_60_character_title() {
		var (_, ada) = await app.JoinAsync("Ada");
		var title = new string('a', 60);

		var response = await ada.PutAsJsonAsync("/api/wishlists/mine", new RenameWishlist(title), Ct);

		Assert.Equal(title, (await response.Content.ReadFromJsonAsync<OwnWishlist>(Ct))!.Title);
	}

	[Fact]
	public async Task Owner_and_gift_givers_see_when_an_item_was_added() {
		var (_, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");
		var wishlistId = (await ada.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var before = DateTimeOffset.UtcNow.AddMinutes(-1);

		await ada.PostAsJsonAsync("/api/wishlists/mine/items", Item(), Ct);

		var mine = await ada.GetFromJsonAsync<OwnWishlist>("/api/wishlists/mine", Ct);
		var theirs = await bob.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{wishlistId}", Ct);
		var added = Assert.Single(mine!.Items).AddedAt;
		Assert.InRange(added, before, DateTimeOffset.UtcNow.AddMinutes(1));
		Assert.Equal(added, Assert.Single(theirs!.Items).AddedAt);
	}

	[Fact]
	public async Task Members_include_item_counts() {
		var (adaId, ada) = await app.JoinAsync("Ada");
		await ada.PostAsJsonAsync("/api/wishlists/mine/items", Item(), Ct);
		await ada.PostAsJsonAsync("/api/wishlists/mine/items", Item("Hat") with { ReallyWant = false }, Ct);

		var members = await ada.GetFromJsonAsync<List<Member>>("/api/members", Ct);
		var self = Assert.Single(members!, x => x.Id == adaId);

		Assert.Equal(2, self.ItemCount);
		Assert.Equal(1, self.ReallyWantCount);
	}

	[Fact]
	public async Task Purchases_mine_lists_only_my_marks_across_lists() {
		var (_, ada) = await app.JoinAsync("Ada");
		var (_, cy) = await app.JoinAsync("Cy");
		var (bobId, bob) = await app.JoinAsync("Bob");
		var adaList = (await ada.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var cyList = (await cy.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var socks = await (await ada.PostAsJsonAsync("/api/wishlists/mine/items", Item(), Ct)).Content.ReadFromJsonAsync<OwnItem>(Ct);
		var hat = await (await cy.PostAsJsonAsync("/api/wishlists/mine/items", Item("Hat"), Ct)).Content.ReadFromJsonAsync<OwnItem>(Ct);
		var scarf = await (await cy.PostAsJsonAsync("/api/wishlists/mine/items", Item("Scarf"), Ct)).Content.ReadFromJsonAsync<OwnItem>(Ct);

		await bob.PutAsync($"/api/wishlists/{adaList}/items/{socks!.Id}/bought", null, Ct);
		await bob.PutAsync($"/api/wishlists/{cyList}/items/{hat!.Id}/bought", null, Ct);
		await ada.PutAsync($"/api/wishlists/{cyList}/items/{scarf!.Id}/bought", null, Ct);
		await ada.DeleteAsync($"/api/wishlists/mine/items/{socks.Id}", Ct);

		var mine = await bob.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct);

		Assert.Equal(2, mine!.Count);
		Assert.Contains(mine, x => x.ItemId == socks.Id && x.RemovedByOwner && x.OwnerId != bobId);
		Assert.Contains(mine, x => x.ItemId == hat.Id && !x.RemovedByOwner);
		Assert.DoesNotContain(mine, x => x.ItemId == scarf.Id);
	}

	[Fact]
	public async Task Owner_can_add_edit_remove_and_rename() {
		var (_, client) = await app.JoinAsync("Ada");

		var created = await client.PostAsJsonAsync("/api/wishlists/mine/items", Item(), Ct);
		Assert.Equal(HttpStatusCode.Created, created.StatusCode);
		var item = await created.Content.ReadFromJsonAsync<OwnItem>(Ct);

		var edited = await client.PutAsJsonAsync($"/api/wishlists/mine/items/{item!.Id}", Item("Fancy socks"), Ct);
		Assert.Equal(HttpStatusCode.OK, edited.StatusCode);

		var renamed = await client.PutAsJsonAsync("/api/wishlists/mine", new RenameWishlist("Ada's Christmas"), Ct);
		Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);

		var mine = await client.GetFromJsonAsync<OwnWishlist>("/api/wishlists/mine", Ct);
		Assert.Equal("Ada's Christmas", mine!.Title);
		Assert.Equal("Fancy socks", Assert.Single(mine.Items).Name);

		var removed = await client.DeleteAsync($"/api/wishlists/mine/items/{item.Id}", Ct);
		Assert.Equal(HttpStatusCode.NoContent, removed.StatusCode);
		Assert.Empty((await client.GetFromJsonAsync<OwnWishlist>("/api/wishlists/mine", Ct))!.Items);
	}

	[Fact]
	public async Task Invalid_items_are_rejected() {
		var (_, client) = await app.JoinAsync("Ada");

		var response = await client.PostAsJsonAsync(
			"/api/wishlists/mine/items",
			new ItemRequest(" ", "javascript:alert(1)", -1, null, false, Quantity: 0),
			Ct);

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
		var body = await response.Content.ReadAsStringAsync(Ct);
		Assert.Contains("name", body);
		Assert.Contains("link", body);
		Assert.Contains("price", body);
		Assert.Contains("quantity", body);
	}

	[Fact]
	public async Task Gift_givers_see_who_bought_but_the_owner_never_does() {
		var (_, owner) = await app.JoinAsync("Ada");
		var (bobId, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		var wishlistId = (await owner.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var item = await (await owner.PostAsJsonAsync("/api/wishlists/mine/items", Item(), Ct))
			.Content.ReadFromJsonAsync<OwnItem>(Ct);

		var marked = await bob.PutAsync($"/api/wishlists/{wishlistId}/items/{item!.Id}/bought", null, Ct);
		Assert.Equal(HttpStatusCode.NoContent, marked.StatusCode);

		var seenByCy = await cy.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{wishlistId}", Ct);
		var copy = Assert.Single(Assert.Single(seenByCy!.Items).Copies);
		Assert.Null(copy.GroupGiftId);
		Assert.Equal(new Giver(bobId, "Bob Test"), Assert.Single(copy.Givers));

		// The owner's view has no bought fields at all, by id or through /mine.
		var byId = await owner.GetAsync($"/api/wishlists/{wishlistId}", Ct);
		Assert.Equal(HttpStatusCode.Redirect, byId.StatusCode);
		Assert.Equal("/api/wishlists/mine", byId.Headers.Location!.OriginalString);

		var mine = await owner.GetStringAsync("/api/wishlists/mine", Ct);
		Assert.DoesNotContain("bought", mine, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain(bobId.ToString(), mine);
	}

	[Fact]
	public async Task Owner_cannot_mark_or_unmark_their_own_items() {
		var (_, owner) = await app.JoinAsync("Ada");
		var wishlistId = (await owner.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var item = await (await owner.PostAsJsonAsync("/api/wishlists/mine/items", Item(), Ct))
			.Content.ReadFromJsonAsync<OwnItem>(Ct);

		var mark = await owner.PutAsync($"/api/wishlists/{wishlistId}/items/{item!.Id}/bought", null, Ct);
		var unmark = await owner.DeleteAsync($"/api/wishlists/{wishlistId}/items/{item.Id}/bought", Ct);

		Assert.Equal(HttpStatusCode.Forbidden, mark.StatusCode);
		Assert.Equal(HttpStatusCode.Forbidden, unmark.StatusCode);
	}

	[Fact]
	public async Task Only_one_person_can_buy_a_single_copy_and_only_they_can_unmark_it() {
		var (_, owner) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		var wishlistId = (await owner.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var item = await (await owner.PostAsJsonAsync("/api/wishlists/mine/items", Item(), Ct))
			.Content.ReadFromJsonAsync<OwnItem>(Ct);
		var bought = $"/api/wishlists/{wishlistId}/items/{item!.Id}/bought";

		Assert.Equal(HttpStatusCode.NoContent, (await bob.PutAsync(bought, null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await bob.PutAsync(bought, null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await cy.PutAsync(bought, null, Ct)).StatusCode);
		// Cy holds no copy, so Cy's unmark changes nothing.
		Assert.Equal(HttpStatusCode.NoContent, (await cy.DeleteAsync(bought, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await cy.PutAsync(bought, null, Ct)).StatusCode);

		Assert.Equal(HttpStatusCode.NoContent, (await bob.DeleteAsync(bought, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent, (await cy.PutAsync(bought, null, Ct)).StatusCode);
	}

	[Fact]
	public async Task Items_removed_after_being_bought_stay_visible_to_gift_givers() {
		var (_, owner) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");
		var wishlistId = (await owner.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		var bought = await (await owner.PostAsJsonAsync("/api/wishlists/mine/items", Item("Bought"), Ct))
			.Content.ReadFromJsonAsync<OwnItem>(Ct);
		var notBought = await (await owner.PostAsJsonAsync("/api/wishlists/mine/items", Item("Not bought"), Ct))
			.Content.ReadFromJsonAsync<OwnItem>(Ct);

		await bob.PutAsync($"/api/wishlists/{wishlistId}/items/{bought!.Id}/bought", null, Ct);
		await owner.DeleteAsync($"/api/wishlists/mine/items/{bought.Id}", Ct);
		await owner.DeleteAsync($"/api/wishlists/mine/items/{notBought!.Id}", Ct);

		var seen = await bob.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{wishlistId}", Ct);
		var item = Assert.Single(seen!.Items);
		Assert.Equal(bought.Id, item.Id);
		Assert.True(item.RemovedByOwner);
	}

	[Fact]
	public async Task Owner_cannot_edit_someone_elses_items() {
		var (_, owner) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");
		var item = await (await owner.PostAsJsonAsync("/api/wishlists/mine/items", Item(), Ct))
			.Content.ReadFromJsonAsync<OwnItem>(Ct);

		var response = await bob.PutAsJsonAsync($"/api/wishlists/mine/items/{item!.Id}", Item("Hacked"), Ct);

		Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
	}
}
