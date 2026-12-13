namespace UnMango.Wishlists.Api.Domain;

public sealed record MemberJoined(
	Guid MemberId,
	string GoogleSubject,
	string Email,
	string DisplayName,
	string? AvatarUrl);

/// <summary>The member chose a theme and whether it follows the phone's setting (<c>phone</c>) or always shows <c>light</c> or <c>dark</c>.</summary>
public sealed record AppearanceChosen(string ThemeId, string Mode);

/// <summary>The member chose the name others see, or cleared it with null to go back to their Google name.</summary>
public sealed record DisplayNameChosen(string? Name);

/// <param name="GoogleName">The name from the member's Google account when they joined. Sign-in never changes it.</param>
/// <param name="Appearance">The member's latest choice, or null until they make one.</param>
/// <param name="ChosenName">The name the member chose, or null to show <paramref name="GoogleName" />.</param>
public sealed record MemberView(
	Guid Id,
	string GoogleSubject,
	string Email,
	string GoogleName,
	string? AvatarUrl,
	AppearanceChosen? Appearance = null,
	string? ChosenName = null)
{
	/// <summary>The name every other screen shows for the member.</summary>
	public string DisplayName => ChosenName ?? GoogleName;

	public static MemberView Create(MemberJoined e) =>
		new(e.MemberId, e.GoogleSubject, e.Email, e.DisplayName, e.AvatarUrl);

	public MemberView Apply(AppearanceChosen e) => this with { Appearance = e };

	public MemberView Apply(DisplayNameChosen e) => this with { ChosenName = e.Name };
}
