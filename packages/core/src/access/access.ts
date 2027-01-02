import { AbilityBuilder, createMongoAbility, type MongoAbility } from "@casl/ability";

/** What decides the rights of a user. Read it anew for every request. */
export interface Actor {
  userId: string;
  isAdmin: boolean;
  /** The units the user may edit, including everything below the units they were given. */
  unitIds: readonly string[];
}

/** What a right is checked on, reduced to the fields that decide. `docs/concept.md` has the rules. */
export type ProtectedObject =
  | { type: "Event"; unitId: string | null }
  | { type: "Source"; ownerUnitId: string | null; defaultUnitId: string | null }
  | { type: "PublishedCalendar"; ownerUnitId: string }
  | { type: "OrgUnit"; id: string; parentId: string | null }
  /** Two events that may be the same, with the units of both. */
  | { type: "Duplicate"; firstUnitId: string | null; secondUnitId: string | null }
  | { type: "RuleSet" }
  /** Which kinds of suggestions people see. The suggestions themselves follow their event. */
  | { type: "SuggestionSetting" }
  /** Places are shared by all units. */
  | { type: "Place" }
  /** Organisers that feeds name by a UID, with e-mail address and phone number. */
  | { type: "FeedOrganizer" }
  /** Users, their role, their rights on units and the links for new passwords. */
  | { type: "User" }
  /** The password itself, which everybody chooses alone. */
  | { type: "Password"; userId: string }
  | { type: "ApiToken"; userId: string }
  /** The list of all changes. Those of one object are open to everybody who may read it. */
  | { type: "AuditLog" };

export type Action = "read" | "create" | "update" | "move" | "delete";

type Ability = MongoAbility<[Action | "manage", ProtectedObject["type"] | ProtectedObject | "all"]>;

/** The rights of one user during one request. */
export interface Access extends Actor {
  readonly ability: Ability;
}

export class AccessDeniedError extends Error {
  override name = "AccessDeniedError";
}

export function createAccess(actor: Actor): Access {
  const { can, cannot, build } = new AbilityBuilder<Ability>(createMongoAbility);
  const covered = { $in: [...actor.unitIds] };

  if (actor.isAdmin) {
    can("manage", "all");
    // Whoever creates a token gets to see it, and would act as its owner.
    cannot("create", "ApiToken", { userId: { $ne: actor.userId } });
    cannot("manage", "Password");
  } else {
    can(["read", "update"], "Event", { unitId: covered });
    can("manage", "Source", {
      ownerUnitId: covered,
      defaultUnitId: { $in: [null, ...actor.unitIds] },
    });
    can("manage", "PublishedCalendar", { ownerUnitId: covered });
    can(["read", "update"], "OrgUnit", { id: covered });
    can(["create", "move", "delete"], "OrgUnit", { parentId: covered });
    can(["read", "update"], "Duplicate", { firstUnitId: covered, secondUnitId: covered });
    can("manage", "ApiToken", { userId: actor.userId });
  }
  // Places have nothing to hide, and editors choose among them.
  can("read", "Place");
  can("update", "Password", { userId: actor.userId });

  return { ...actor, ability: build({ detectSubjectType: (object) => object.type }) };
}

/** Whether the action is allowed on every one of the objects. */
export function isAllowed(
  access: Access,
  action: Action,
  ...objects: [ProtectedObject, ...ProtectedObject[]]
): boolean {
  return objects.every((object) => access.ability.can(action, object));
}

/**
 * The one check before every write; throws `AccessDeniedError`. If a change moves an object to
 * another unit, pass the object as it was and as it will be.
 */
export function authorize(
  access: Access,
  action: Action,
  ...objects: [ProtectedObject, ...ProtectedObject[]]
): void {
  if (!isAllowed(access, action, ...objects)) {
    throw new AccessDeniedError(`User ${access.userId} may not ${action} ${objects[0].type}`);
  }
}
