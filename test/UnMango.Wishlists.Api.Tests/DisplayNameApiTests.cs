using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using UnMango.Wishlists.Api.Api;
using UnMango.Wishlists.Api.Auth;
using UnMango.Wishlists.Api.Domain;

namespace UnMango.Wishlists.Api.Tests;

public sealed class DisplayNameApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;
	private const string Path = "/api/me/display-name";

	private static async Task<Me> MeAsync(HttpClient client) =>
		(await client.GetFromJsonAsync<Me>("/api/me", Ct))!;

	private static Task<HttpResponseMessage> ChooseAsync(HttpClient client, string? name) =>
		client.PutAsJsonAsync(Path, new ChooseDisplayName(name), Ct);

	[Fact]
	public async Task A_new_member_shows_their_Google_name() {
		var (_, ada) = await app.JoinAsync("Ada");

		var me = await MeAsync(ada);

		Assert.Equal(("Ada Test", null, "Ada Test"), (me.GoogleName, me.ChosenName, me.DisplayName));
	}

	[Fact]
	public async Task Choosing_a_name_keeps_the_Google_name_beside_it() {
		var (_, ada) = await app.JoinAsync("Ada");

		var response = await ChooseAsync(ada, "  Ace  ");

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		var me = (await response.Content.ReadFromJsonAsync<Me>(Ct))!;
		Assert.Equal(("Ada Test", "Ace", "Ace"), (me.GoogleName, me.ChosenName, me.DisplayName));
		Assert.Equal(me, await MeAsync(ada));
	}

	[Fact]
	public async Task The_last_name_replaces_earlier_ones() {
		var (_, ada) = await app.JoinAsync("Ada");

		await ChooseAsync(ada, "Ace");
		await ChooseAsync(ada, "Ada B");

		Assert.Equal("Ada B", (await MeAsync(ada)).DisplayName);
	}

	[Fact]
	public async Task Clearing_the_name_brings_back_the_Google_name() {
		var (_, ada) = await app.JoinAsync("Ada");
		await ChooseAsync(ada, "Ace");

		var response = await ChooseAsync(ada, null);

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		var me = await MeAsync(ada);
		Assert.Equal((null, "Ada Test"), (me.ChosenName, me.DisplayName));
	}

	[Fact]
	public async Task Another_member_can_use_the_same_name() {
		var (_, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");
		await ChooseAsync(ada, "Sam");

		var response = await ChooseAsync(bob, "sam");

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		Assert.Equal("sam", (await MeAsync(bob)).DisplayName);
	}

	[Fact]
	public async Task A_name_of_forty_characters_after_trimming_is_accepted() {
		var (_, ada) = await app.JoinAsync("Ada");
		var name = new string('x', 40);

		var response = await ChooseAsync(ada, $"  {name}  ");

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		Assert.Equal(name, (await MeAsync(ada)).ChosenName);
	}

	[Theory]
	[InlineData("")]
	[InlineData("   ")]
	[InlineData("a name that runs much longer than forty chars")]
	public async Task Blank_and_over_long_names_return_bad_request(string name) {
		var (_, ada) = await app.JoinAsync("Ada");

		var response = await ChooseAsync(ada, name);

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
		Assert.Null((await MeAsync(ada)).ChosenName);
	}

	[Fact]
	public async Task Choosing_a_name_needs_a_signed_in_member() {
		var response = await ChooseAsync(app.Anonymous(), "Sam");

		Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
	}

	[Fact]
	public async Task Signing_in_again_keeps_the_chosen_and_Google_names() {
		using var scope = app.Services.CreateScope();
		var signIn = scope.ServiceProvider.GetRequiredService<MemberSignIn>();
		var subject = Guid.NewGuid().ToString("N");
		var joined = await signIn.FindOrJoinAsync(new GoogleProfile(subject, $"{subject}@example.com", "Ada Test", "Ada", null), Ct);
		var ada = app.SignedInAs(joined.Id);
		await ChooseAsync(ada, "Ace");

		await signIn.FindOrJoinAsync(new GoogleProfile(subject, $"{subject}@example.com", "Ada Renamed", "Ada", null), Ct);

		var me = await MeAsync(ada);
		Assert.Equal(("Ada Test", "Ace"), (me.GoogleName, me.ChosenName));
	}

	[Fact]
	public async Task Every_response_that_names_a_member_uses_the_chosen_name() {
		var (adaId, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");
		var (_, cy) = await app.JoinAsync("Cy");
		var adaList = (await MeAsync(ada)).WishlistId;
		var item = await (await ada.PostAsJsonAsync(
				"/api/wishlists/mine/items", new ItemRequest("Board game", null, 60m, null, false, 1, true), Ct))
			.Content.ReadFromJsonAsync<OwnItem>(Ct);
		var groupGifts = $"/api/wishlists/{adaList}/items/{item!.Id}/group-gifts";
		await bob.PostAsJsonAsync(groupGifts, new StartGroupGift(), Ct);
		var gift = await cy.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{adaList}", Ct);
		await cy.PutAsync($"{groupGifts}/{gift!.Items.Single().Copies.Single().GroupGiftId}", null, Ct);

		await ChooseAsync(ada, "Ace");
		await ChooseAsync(bob, "Bobby");

		var members = await cy.GetFromJsonAsync<List<Member>>("/api/members", Ct);
		Assert.Equal("Ace", Assert.Single(members!, x => x.Id == adaId).DisplayName);
		gift = await cy.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{adaList}", Ct);
		Assert.Equal("Ace", gift!.OwnerName);
		Assert.Contains("Bobby", gift.Items.Single().Copies.Single().Givers.Select(x => x.Name));
		var purchase = Assert.Single((await cy.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct))!);
		Assert.Equal("Ace", purchase.OwnerName);
		Assert.Equal(["Bobby"], purchase.Others);
	}
}
