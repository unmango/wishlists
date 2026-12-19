using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class WriteInsApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;

	private sealed record Person(Guid Id, HttpClient Client);

	/// <summary>Ada owns the wishlist; Bob writes in on it; Cy and Dee give gifts too.</summary>
	private sealed record Setup(Guid WishlistId, Person Ada, Person Bob, Person Cy, Person Dee)
	{
		public string WriteIns => $"/api/wishlists/{WishlistId}/write-ins";
		public string Item(Guid itemId) => $"/api/wishlists/{WishlistId}/items/{itemId}";
	}

	private async Task<Setup> HouseholdAsync() {
		var join = async (string name) => {
			var (id, client) = await app.JoinAsync(name);
			return new Person(id, client);
		};
		var ada = await join("Ada");
		var wishlistId = (await ada.Client.GetFromJsonAsync<Me>("/api/me", Ct))!.WishlistId;
		return new Setup(wishlistId, ada, await join("Bob"), await join("Cy"), await join("Dee"));
	}

	private static WriteInRequest Puzzle(bool gettingIt = false, bool goodForGroupGift = false) =>
		new("Puzzle", "https://shop.example.com/puzzle", 30m, "1000 pieces", 1, goodForGroupGift, GettingIt: gettingIt);

	private static async Task<Guid> WriteInAsync(Setup setup, HttpClient client, WriteInRequest req) {
		var response = await client.PostAsJsonAsync(setup.WriteIns, req, Ct);
		Assert.Equal(HttpStatusCode.Created, response.StatusCode);
		return Guid.Parse(response.Headers.Location!.OriginalString.Split('/')[^1]);
	}

	private static async Task<GiftWishlist> SeenByAsync(Setup setup, HttpClient client) =>
		(await client.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{setup.WishlistId}", Ct))!;

	private static async Task<List<MyPurchase>> PurchasesOfAsync(HttpClient client) =>
		(await client.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct))!;

	private static async Task<string> NameOfAsync(HttpClient client) =>
		(await client.GetFromJsonAsync<Me>("/api/me", Ct))!.DisplayName;

	[Fact]
	public async Task A_writer_getting_it_marks_their_copy_in_the_same_step() {
		var setup = await HouseholdAsync();

		var itemId = await WriteInAsync(setup, setup.Bob.Client, Puzzle(gettingIt: true));

		var list = await SeenByAsync(setup, setup.Cy.Client);
		Assert.Empty(list.Items);
		var writeIn = Assert.Single(list.WriteIns);
		Assert.Equal(
			(itemId, "Puzzle", "https://shop.example.com/puzzle", 30m, "1000 pieces", false, false, 1),
			(writeIn.Id, writeIn.Name, writeIn.Link, writeIn.Price, writeIn.Notes, writeIn.ReallyWant, writeIn.RemovedByOwner, writeIn.Quantity));
		Assert.Equal(new Giver(setup.Bob.Id, await NameOfAsync(setup.Bob.Client)), writeIn.Writer);
		Assert.Equal(setup.Bob.Id, Assert.Single(Assert.Single(writeIn.Copies).Givers).Id);

		var bought = Assert.Single(await PurchasesOfAsync(setup.Bob.Client));
		Assert.Equal((itemId, true, false), (bought.ItemId, bought.WriteIn, bought.RemovedByOwner));
	}

	[Fact]
	public async Task A_writer_leaves_an_idea_for_someone_else_to_take() {
		var setup = await HouseholdAsync();

		var itemId = await WriteInAsync(setup, setup.Bob.Client, Puzzle());

		Assert.Empty(Assert.Single((await SeenByAsync(setup, setup.Cy.Client)).WriteIns).Copies);
		Assert.Empty(await PurchasesOfAsync(setup.Bob.Client));
		Assert.Equal(HttpStatusCode.NoContent, (await setup.Cy.Client.PutAsync($"{setup.Item(itemId)}/bought", null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Conflict, (await setup.Dee.Client.PutAsync($"{setup.Item(itemId)}/bought", null, Ct)).StatusCode);
		Assert.True(Assert.Single(await PurchasesOfAsync(setup.Cy.Client)).WriteIn);

		// Buying notes and giving a copy back work on a write-in as on any item.
		await setup.Cy.Client.PutAsJsonAsync($"{setup.Item(itemId)}/bought/buying-note", new SetBuyingNote("The ocean one"), Ct);
		Assert.Equal("The ocean one", Assert.Single(Assert.Single((await SeenByAsync(setup, setup.Dee.Client)).WriteIns).Copies).BuyingNote);
		Assert.Equal(HttpStatusCode.NoContent, (await setup.Cy.Client.DeleteAsync($"{setup.Item(itemId)}/bought", Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent, (await setup.Dee.Client.PutAsync($"{setup.Item(itemId)}/bought", null, Ct)).StatusCode);
	}

	[Fact]
	public async Task Write_ins_list_newest_first_apart_from_the_owners_items() {
		var setup = await HouseholdAsync();
		await setup.Ada.Client.PostAsJsonAsync("/api/wishlists/mine/items", new ItemRequest("Socks", null, null, null, false), Ct);

		await WriteInAsync(setup, setup.Bob.Client, Puzzle());
		await WriteInAsync(setup, setup.Cy.Client, Puzzle() with { Name = "Kite" });

		var list = await SeenByAsync(setup, setup.Dee.Client);
		Assert.Equal(["Socks"], list.Items.Select(x => x.Name));
		Assert.Equal(["Kite", "Puzzle"], list.WriteIns.Select(x => x.Name));
	}

	[Fact]
	public async Task An_open_ended_write_in_takes_any_number_of_copies_until_its_writer_turns_that_off() {
		var setup = await HouseholdAsync();
		var itemId = await WriteInAsync(setup, setup.Bob.Client, Puzzle(gettingIt: true) with { OpenEnded = true, Quantity = null });

		Assert.Equal(HttpStatusCode.NoContent, (await setup.Cy.Client.PutAsync($"{setup.Item(itemId)}/bought", null, Ct)).StatusCode);
		var writeIn = Assert.Single((await SeenByAsync(setup, setup.Dee.Client)).WriteIns);
		Assert.True(writeIn.OpenEnded);
		Assert.Equal(2, writeIn.Copies.Count);

		await setup.Bob.Client.PutAsJsonAsync($"{setup.WriteIns}/{itemId}", Puzzle() with { OpenEnded = false, Quantity = null }, Ct);
		writeIn = Assert.Single((await SeenByAsync(setup, setup.Dee.Client)).WriteIns);
		Assert.Equal((false, 2), (writeIn.OpenEnded, writeIn.Quantity));
		Assert.Equal(HttpStatusCode.Conflict, (await setup.Dee.Client.PutAsync($"{setup.Item(itemId)}/bought", null, Ct)).StatusCode);
	}

	[Fact]
	public async Task The_owner_gets_no_trace_of_a_write_in() {
		var setup = await HouseholdAsync();
		var itemId = await WriteInAsync(setup, setup.Bob.Client, Puzzle(gettingIt: true));
		var ada = setup.Ada.Client;

		var mine = await ada.GetStringAsync("/api/wishlists/mine", Ct);
		Assert.DoesNotContain("Puzzle", mine);
		Assert.DoesNotContain(itemId.ToString(), mine);
		Assert.Equal(HttpStatusCode.Redirect, (await ada.GetAsync($"/api/wishlists/{setup.WishlistId}", Ct)).StatusCode);
		var members = await ada.GetFromJsonAsync<List<Member>>("/api/members", Ct);
		Assert.Equal(0, members!.Single(x => x.Id == setup.Ada.Id).ItemCount);
		Assert.Empty(await PurchasesOfAsync(ada));

		// Every write-in endpoint answers the owner as if the write-in didn't exist.
		Assert.Equal(HttpStatusCode.NotFound, (await ada.PutAsync($"{setup.Item(itemId)}/bought", null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NotFound, (await ada.PutAsJsonAsync($"{setup.WriteIns}/{itemId}", Puzzle(), Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NotFound, (await ada.DeleteAsync($"{setup.WriteIns}/{itemId}", Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NotFound, (await ada.PutAsJsonAsync($"/api/wishlists/mine/items/{itemId}",
			new ItemRequest("Puzzle", null, null, null, false), Ct)).StatusCode);
	}

	[Fact]
	public async Task An_owner_cant_write_in_on_their_own_wishlist() {
		var setup = await HouseholdAsync();

		var response = await setup.Ada.Client.PostAsJsonAsync(setup.WriteIns, Puzzle(), Ct);

		Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
		Assert.Empty((await SeenByAsync(setup, setup.Bob.Client)).WriteIns);
	}

	[Theory]
	[InlineData("reallyWant")]
	[InlineData("name")]
	[InlineData("link")]
	public async Task A_write_in_with_a_bad_field_is_refused(string field) {
		var setup = await HouseholdAsync();
		var req = field switch {
			"reallyWant" => Puzzle() with { ReallyWant = true },
			"name" => Puzzle() with { Name = " " },
			_ => Puzzle() with { Link = "ftp://shop.example.com" },
		};

		var response = await setup.Bob.Client.PostAsJsonAsync(setup.WriteIns, req, Ct);

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
		var problem = await response.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(Ct);
		Assert.Contains(field, problem!.Errors.Keys);
		Assert.Empty((await SeenByAsync(setup, setup.Cy.Client)).WriteIns);
	}

	[Fact]
	public async Task Only_the_writer_edits_or_removes_a_write_in() {
		var setup = await HouseholdAsync();
		var itemId = await WriteInAsync(setup, setup.Bob.Client, Puzzle());
		var url = $"{setup.WriteIns}/{itemId}";

		Assert.Equal(HttpStatusCode.Forbidden, (await setup.Cy.Client.PutAsJsonAsync(url, Puzzle() with { Name = "Kite" }, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.Forbidden, (await setup.Cy.Client.DeleteAsync(url, Ct)).StatusCode);

		var edited = Puzzle() with { Name = "Big puzzle", Price = 45m, Link = null, Quantity = 2 };
		Assert.Equal(HttpStatusCode.NoContent, (await setup.Bob.Client.PutAsJsonAsync(url, edited, Ct)).StatusCode);
		var writeIn = Assert.Single((await SeenByAsync(setup, setup.Cy.Client)).WriteIns);
		Assert.Equal(("Big puzzle", 45m, null, 2), (writeIn.Name, writeIn.Price, writeIn.Link, writeIn.Quantity));

		Assert.Equal(HttpStatusCode.NoContent, (await setup.Bob.Client.DeleteAsync(url, Ct)).StatusCode);
		Assert.Empty((await SeenByAsync(setup, setup.Cy.Client)).WriteIns);
		Assert.Equal(HttpStatusCode.NotFound, (await setup.Bob.Client.PutAsJsonAsync(url, edited, Ct)).StatusCode);
	}

	[Fact]
	public async Task A_group_gift_on_a_write_in_stops_its_writer_removing_it() {
		var setup = await HouseholdAsync();
		var itemId = await WriteInAsync(setup, setup.Bob.Client, Puzzle(goodForGroupGift: true));
		var groupGifts = $"{setup.Item(itemId)}/group-gifts";

		Assert.Equal(HttpStatusCode.NoContent, (await setup.Cy.Client.PostAsJsonAsync(groupGifts, new StartGroupGift(), Ct)).StatusCode);
		var groupGiftId = Assert.Single(Assert.Single((await SeenByAsync(setup, setup.Dee.Client)).WriteIns).Copies).GroupGiftId;
		Assert.Equal(HttpStatusCode.NoContent, (await setup.Dee.Client.PutAsync($"{groupGifts}/{groupGiftId}", null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent,
			(await setup.Dee.Client.PutAsJsonAsync($"{groupGifts}/{groupGiftId}/share", new SetShare(12.5m), Ct)).StatusCode);

		Assert.Equal(HttpStatusCode.Conflict, (await setup.Bob.Client.DeleteAsync($"{setup.WriteIns}/{itemId}", Ct)).StatusCode);

		var writeIn = Assert.Single((await SeenByAsync(setup, setup.Bob.Client)).WriteIns);
		Assert.True(writeIn.GoodForGroupGift);
		Assert.False(writeIn.RemovedByOwner);
		Assert.Equal([(setup.Cy.Id, null), (setup.Dee.Id, 12.5m)],
			Assert.Single(writeIn.Copies).Givers.Select(x => (x.Id, x.Share)));
	}

	[Fact]
	public async Task A_removed_write_in_stays_for_the_gift_givers_holding_a_copy() {
		var setup = await HouseholdAsync();
		var itemId = await WriteInAsync(setup, setup.Bob.Client, Puzzle());
		await setup.Cy.Client.PutAsync($"{setup.Item(itemId)}/bought", null, Ct);

		Assert.Equal(HttpStatusCode.NoContent, (await setup.Bob.Client.DeleteAsync($"{setup.WriteIns}/{itemId}", Ct)).StatusCode);

		var writeIn = Assert.Single((await SeenByAsync(setup, setup.Dee.Client)).WriteIns);
		Assert.True(writeIn.RemovedByOwner);
		Assert.Equal(setup.Bob.Id, writeIn.Writer?.Id);
		var bought = Assert.Single(await PurchasesOfAsync(setup.Cy.Client));
		Assert.Equal((true, true, await NameOfAsync(setup.Bob.Client)), (bought.WriteIn, bought.RemovedByOwner, bought.WriterName));
		// Nobody takes a new copy of a removed write-in, but the holder can still give theirs back.
		Assert.Equal(HttpStatusCode.NotFound, (await setup.Dee.Client.PutAsync($"{setup.Item(itemId)}/bought", null, Ct)).StatusCode);
		Assert.Equal(HttpStatusCode.NoContent, (await setup.Cy.Client.DeleteAsync($"{setup.Item(itemId)}/bought", Ct)).StatusCode);
		Assert.Empty((await SeenByAsync(setup, setup.Dee.Client)).WriteIns);
	}

	[Fact]
	public async Task Surprise_me_hides_the_writer_from_everyone_but_the_writer() {
		var setup = await HouseholdAsync();
		var itemId = await WriteInAsync(setup, setup.Bob.Client, Puzzle());
		await setup.Cy.Client.PutAsync($"{setup.Item(itemId)}/bought", null, Ct);
		await setup.Bob.Client.DeleteAsync($"{setup.WriteIns}/{itemId}", Ct);
		await setup.Cy.Client.PutAsJsonAsync("/api/me/surprise-me", new ChooseSurpriseMe(true), Ct);
		await setup.Bob.Client.PutAsJsonAsync("/api/me/surprise-me", new ChooseSurpriseMe(true), Ct);

		Assert.Equal(new Giver(null, null), Assert.Single((await SeenByAsync(setup, setup.Cy.Client)).WriteIns).Writer);
		Assert.Null(Assert.Single(await PurchasesOfAsync(setup.Cy.Client)).WriterName);
		Assert.Equal(setup.Bob.Id, Assert.Single((await SeenByAsync(setup, setup.Bob.Client)).WriteIns).Writer?.Id);
	}
}
