namespace UnMango.Wishlists.Api.Domain;

public sealed record MemberJoined(
	Guid MemberId,
	string GoogleSubject,
	string Email,
	string DisplayName,
	string? AvatarUrl);

/// <summary>The member chose a theme and whether it follows the phone's setting (<c>phone</c>) or always shows <c>light</c> or <c>dark</c>.</summary>
public sealed record AppearanceChosen(string ThemeId, string Mode);

/// <param name="Appearance">The member's latest choice, or null until they make one.</param>
public sealed record MemberView(
	Guid Id,
	string GoogleSubject,
	string Email,
	string DisplayName,
	string? AvatarUrl,
	AppearanceChosen? Appearance = null)
{
	public static MemberView Create(MemberJoined e) =>
		new(e.MemberId, e.GoogleSubject, e.Email, e.DisplayName, e.AvatarUrl);

	public MemberView Apply(AppearanceChosen e) => this with { Appearance = e };
}
