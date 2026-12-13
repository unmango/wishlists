# How should Marten keep circles apart?

Research for [#595](https://github.com/unmango/wishlists/issues/595). Question: should one deployment that hosts several circles use Marten's built-in conjoined multi-tenancy (a tenant id on every stream, event and document), or a plain circle id on wishlist streams and views?

## Recommendation

**Use a plain circle id, not Marten tenancy.** Give wishlists (and memberships) a circle id in their events and views, keep the person as one circle-free member, and put every circle-scoped read behind one small query helper so no endpoint queries `MemberView` or `WishlistView` without a circle.

Conjoined tenancy buys automatic filtering, which is real protection, but it costs a schema change to `mt_events` and `mt_streams` that the docs give no in-place migration path for, a person split into one member per circle, and a rework of the startup rebuild and the stored-events test. With one replica and tiny data (ADR 0001), those costs outweigh the gain. Revisit tenancy only if circles ever need hard isolation (separate databases, per-circle deletion on request, or circles run by people other than the maintainer).

## What the code assumes today

Marten `9.64.0` (`src/UnMango.Wishlists.Api/UnMango.Wishlists.Api.csproj`). The current docs at martendb.io cover v10.x (the "latest (v10.x)" label in the version menu, [events/storage](https://martendb.io/events/storage.html)); older hosted docs stop at v7.x, so this note relies on the v10 pages and flags the points the docs leave unclear for 9.64. NuGet lists 9.64.0 and 10.0.1 as published.

- `Storage/WishlistsStore.cs` registers three inline snapshots (`MemberView`, `WishlistView`, `PurchasesView`), a unique index on `MemberView.GoogleSubject`, an index on `WishlistView.OwnerId`, and the `DataProtectionKey` document. No tenancy settings, so everything uses Marten's default `TenancyStyle.Single`.
- `Auth/MemberSignIn.cs` creates a member, one wishlist and one purchases stream at first sign-in, and comments that it holds the only "one wishlist per person" assumption.
- `Api/WishlistsApi.cs` reads whole tables: `/members` loads every `MemberView` and `WishlistView`; `/purchases/mine` loads every `PurchasesView`; `OwnWishlistAsync` finds a wishlist by `OwnerId` alone.
- `RebuildViewsOnStartup` replays every view on each start; the `Thumbnails` subscription keeps its own position (ADR 0001).
- Events carry no tenant or circle data today.

## Option A: Marten conjoined tenancy

What the docs say:

- Opt in with `opts.Events.TenancyStyle = TenancyStyle.Conjoined` for events ([Event Store Multi-Tenancy](https://martendb.io/events/multitenancy.html)) and `Policies.AllDocumentsAreMultiTenanted()` or `Schema.For<T>().MultiTenanted()` for documents, with `SingleTenanted()` to opt a type out ([Multi-Tenanted Documents](https://martendb.io/documents/multi-tenancy.html)).
- Conjoined tables gain a varchar `tenant_id` column whose default is `*DEFAULT*` (`StorageConstants.DefaultTenantId`); `mt_events` and `mt_streams` both list a `tenant_id` column ([documents](https://martendb.io/documents/multi-tenancy.html), [events/storage](https://martendb.io/events/storage.html)).
- Sessions carry a tenant: `store.LightweightSession("tenant1")`, `store.QuerySession("tenant1")`, `session.ForTenant("tenant2")`. Queries filter to the session's tenant unless they call `x.AnyTenant()` or `x.TenantIsOneOf(...)` ([documents](https://martendb.io/documents/multi-tenancy.html)).
- Unique indexes can be per tenant or `TenancyScope.Global` ([documents](https://martendb.io/documents/multi-tenancy.html)).
- "Global" projections (since 8.5) write a chosen aggregate's events under the default tenant whatever the session's tenant, and mark its storage single-tenanted; `AppendOptimistic()` and `AppendExclusive()` do not support them yet ([events/multitenancy](https://martendb.io/events/multitenancy.html)).
- Per-tenant partitioning of the event tables (`UseTenantPartitionedEvents`, since 9.4) requires Quick append mode, and the per-tenant daemon agents, per-tenant rebuilds and tenant soft-disable belong to the 9.4 to 9.13 feature set ([events/multitenancy](https://martendb.io/events/multitenancy.html), [rebuilding](https://martendb.io/events/projections/rebuilding.html)).
- The only documented migration is `ConjoinedToPartitionedMigration`, from an existing conjoined store to a partitioned one: offline, about twice the event-store disk during the window, and inline projection documents need a rebuild afterwards ([events/multitenancy](https://martendb.io/events/multitenancy.html)). The docs describe no migration from `Single` to `Conjoined`, and the documents page states no rule for what existing rows receive when a type turns multi-tenanted.
- The ASP.NET integration page shows no way to pick a session's tenant from the request; the app would need its own session factory ([hostbuilder](https://martendb.io/configuration/hostbuilder.html), [configuration/multitenancy](https://martendb.io/configuration/multitenancy.html)).

How it fits the four requirements:

| Requirement | Effect |
| --- | --- |
| A person in several circles, one wishlist per circle | Each circle holds its own `MemberView`, so one Google account becomes one member per circle with separate member ids. The identity link (Google subject to circles) has to live in a single-tenanted document or global projection, and the sign-in cookie has to carry both the person and the chosen circle. The `GoogleSubject` unique index turns per tenant. |
| Maintainer screen listing circles | A circle registry has to be a single-tenanted document (tenant ids are plain strings and carry no name). Counts across circles need `AnyTenant()` queries. Workable. |
| Silent migration into the first circle | Switching `Events.TenancyStyle` on a live database changes `mt_events`, `mt_streams` and every view table; the docs document neither the column migration nor the stream primary key under conjoined tenancy. The `*DEFAULT*` column default most likely files existing rows under that tenant, so the first circle either keeps the reserved `*DEFAULT*` id for good or a hand-written SQL update rewrites `tenant_id` across the event and document tables. Neither path counts as silent or supported. |
| ADR 0001 (stored events are contracts) | The tenant lives in a column and leaves event bodies untouched, so the change respects the frozen-event rule. But `StoredEventsTests` appends raw events without a tenant, and `RebuildViewsOnStartup`, the `Thumbnails` subscription and `MartenXmlRepository` all open tenant-less sessions; each needs a tenant-aware rewrite, and `DataProtectionKey` needs an explicit `SingleTenanted()`. |

Strength: a forgotten filter cannot expose another circle's data, because Marten adds the tenant filter to every query on a tenant session.

## Option B: plain circle id on wishlist streams and views

Shape (a sketch, not a design):

- A new `CircleOpened(CircleId, Name)` stream and a `CircleView` give the maintainer screen its list.
- Membership becomes data: a new `MemberJoinedCircle(MemberId, CircleId)` event (on the member stream) or a `CircleId` on a new wishlist event. `MemberView` keeps one row per person, so a Google account keeps one member id across circles.
- `WishlistCreated` gains a nullable `CircleId` (ADR 0001 allows new nullable fields). `WishlistView` applies `null` as a fixed, well-known first-circle id kept in code, so the startup rebuild files every existing wishlist into the first circle with no data change. `PurchasesView` takes the circle from its wishlist.
- Sign-in still creates one wishlist on first join; a new circle membership creates another. `OwnWishlistAsync(memberId)` becomes `OwnWishlistAsync(memberId, circleId)`, and `WishlistView` gains an index on `(OwnerId, CircleId)` or a computed index on `CircleId`.

How it fits the four requirements:

| Requirement | Effect |
| --- | --- |
| A person in several circles, one wishlist per circle | Natural: one member, many memberships, one wishlist per (member, circle). |
| Maintainer screen listing circles | Plain queries on `CircleView` and `WishlistView` grouped by circle. |
| Silent migration into the first circle | Nothing to migrate in the database. The existing rebuild-on-startup (ADR 0001) replays old events and the `null` circle default puts them in the first circle. The first circle's `CircleOpened` event can come from a one-off startup step guarded by "no circles yet". |
| ADR 0001 | Additive only: new event types and nullable fields. `stored-events.json` keeps its old entries and gains new ones; the test needs no tenant plumbing. |

Weakness: isolation depends on the app. Several endpoints load whole tables today (`/members`, `/purchases/mine`); each needs a circle filter, and a future endpoint could forget one. Mitigations: route every circle-scoped read through one helper (for example `session.InCircle(circleId).Wishlists()`), take the circle from the request in one place, and add an API test that signs in to two circles and checks that no endpoint returns the other circle's members, items or bought marks.

## Side by side

| | Conjoined tenancy | Plain circle id |
| --- | --- | --- |
| Protection against a forgotten filter | Built in | App's job (helper plus test) |
| Person in several circles | One member per circle plus a global identity link | One member, many memberships |
| Maintainer screen | `AnyTenant()` plus a single-tenanted registry | Ordinary queries |
| Migrating today's data | Undocumented `Single` to `Conjoined` switch; `*DEFAULT*` or manual SQL | None; null circle replays into the first circle |
| ADR 0001 events | Untouched | Additive fields and events |
| Startup rebuild, subscription, stored-events test, key storage | Each needs a tenant-aware rewrite | Unchanged |
| Future hard isolation (database per circle, per-circle delete) | Ready | Needs a later move |

## Open points

- The docs consulted describe v10.x, while the app pins 9.64.0. Before choosing conjoined tenancy, a spike against a copy of the production database would have to confirm how 9.64 migrates `mt_streams`' primary key and existing rows.
- `CONTEXT.md` has no **Circle** term yet, and its **Household** entry describes one group; the glossary needs an update once the model settles.
