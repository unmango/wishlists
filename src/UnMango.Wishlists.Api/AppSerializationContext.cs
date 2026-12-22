using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(Me))]
[JsonSerializable(typeof(Appearance))]
[JsonSerializable(typeof(ChooseDisplayName))]
[JsonSerializable(typeof(IReadOnlyList<Member>))]
[JsonSerializable(typeof(ItemRequest))]
[JsonSerializable(typeof(WriteInRequest))]
[JsonSerializable(typeof(RenameWishlist))]
[JsonSerializable(typeof(ChooseWishlistTheme))]
[JsonSerializable(typeof(ImportRequest))]
[JsonSerializable(typeof(ReorderRequest))]
[JsonSerializable(typeof(StartGroupGift))]
[JsonSerializable(typeof(SetShare))]
[JsonSerializable(typeof(ImportResult))]
[JsonSerializable(typeof(OwnItem))]
[JsonSerializable(typeof(OwnWishlist))]
[JsonSerializable(typeof(GiftWishlist))]
[JsonSerializable(typeof(IReadOnlyList<MyPurchase>))]
[JsonSerializable(typeof(StatusPage))]
[JsonSerializable(typeof(AppVersion))]
[JsonSerializable(typeof(HttpValidationProblemDetails))]
[JsonSerializable(typeof(ProblemDetails))]
internal partial class AppSerializationContext : JsonSerializerContext;
