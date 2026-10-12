import { describe, expect, it } from "vitest";
import {
  API_IMPORT_KINDS,
  groupIdsOf,
  identityMapping,
  isPcoApiUrl,
  mapCheckinsPage,
  mapDonationsPage,
  mapFundsPage,
  mapGroupsPage,
  mapMembershipsPage,
  mapPeoplePage,
  pcoErrorMessage,
  stripHtml,
  type JsonApiPage,
} from "./pco-api";
import { isChild, missingRequired, projectRow } from "./pco-import";

// Fixtures follow the shapes Planning Center's JSON:API returns (trimmed to
// the attributes the mappers read).
const peoplePage: JsonApiPage = {
  data: [
    {
      type: "Person",
      id: "101",
      attributes: {
        first_name: "Pat",
        last_name: "Rivera",
        birthdate: "1980-04-02",
        gender: "F",
        membership: "Member",
        child: false,
        created_at: "2019-01-05T10:00:00Z",
      },
      relationships: {
        emails: {
          data: [
            { type: "Email", id: "e1" },
            { type: "Email", id: "e2" },
          ],
        },
        phone_numbers: { data: [{ type: "PhoneNumber", id: "ph1" }] },
        addresses: { data: [{ type: "Address", id: "a1" }] },
        households: { data: [{ type: "Household", id: "h1" }] },
      },
    },
    {
      type: "Person",
      id: "102",
      attributes: { first_name: "Sam", last_name: "Rivera", birthdate: "2016-09-01", child: true },
      relationships: {
        emails: { data: [] },
        households: { data: [{ type: "Household", id: "h1" }] },
      },
    },
    {
      type: "Person",
      id: "103",
      attributes: { first_name: "Lone", last_name: null, membership: null },
      relationships: {},
    },
  ],
  included: [
    { type: "Email", id: "e1", attributes: { address: "old@example.com", primary: false } },
    { type: "Email", id: "e2", attributes: { address: "pat@example.com", primary: true } },
    { type: "PhoneNumber", id: "ph1", attributes: { number: "555-0100", primary: true } },
    {
      type: "Address",
      id: "a1",
      attributes: {
        street_line_1: "1 Main St",
        street_line_2: "Apt 2",
        city: "Springfield",
        state: "IL",
        zip: "62701",
        primary: true,
      },
    },
    {
      type: "Household",
      id: "h1",
      attributes: { name: "Rivera Household", primary_contact_id: "101" },
    },
  ],
  meta: { total_count: 3 },
};

describe("mapPeoplePage", () => {
  const { rows, skipped } = mapPeoplePage(peoplePage);

  it("flattens a person with primary contact details and household", () => {
    expect(skipped).toEqual([]);
    expect(rows[0]).toEqual({
      source_id: "101",
      first_name: "Pat",
      last_name: "Rivera",
      email: "pat@example.com",
      phone: "555-0100",
      address_line1: "1 Main St",
      address_line2: "Apt 2",
      city: "Springfield",
      state: "IL",
      postal_code: "62701",
      birthdate: "1980-04-02",
      gender: "F",
      membership: "Member",
      child: "false",
      household_id: "h1",
      household_name: "Rivera Household",
      household_primary: "true",
      created_at: "2019-01-05T10:00:00Z",
    });
  });

  it("marks children and non-primary household members", () => {
    expect(rows[1]).toMatchObject({
      source_id: "102",
      child: "true",
      household_id: "h1",
      household_primary: "false",
    });
    expect(rows[1].email).toBeUndefined();
    expect(isChild(rows[1])).toBe(true);
    expect(isChild(rows[0])).toBe(false);
  });

  it("drops blank values so rows look like projected CSV rows", () => {
    expect(rows[2]).toEqual({ source_id: "103", first_name: "Lone" });
  });

  it("produces rows the importer projects unchanged with the identity mapping", () => {
    const mapping = identityMapping("people");
    expect(projectRow(rows[0], mapping)).toEqual(rows[0]);
  });
});

describe("mapGroupsPage", () => {
  const page: JsonApiPage = {
    data: [
      {
        type: "Group",
        id: "g1",
        attributes: {
          name: "Young Adults",
          description: "<p>Tuesdays &amp; pizza</p>",
          schedule: "Tuesdays 7pm",
          public_church_center_web_url: "https://example.churchcenter.com/groups/ya",
          archived_at: null,
        },
        relationships: {
          group_type: { data: { type: "GroupType", id: "t1" } },
          location: { data: { type: "Location", id: "l1" } },
        },
      },
      {
        type: "Group",
        id: "g2",
        attributes: { name: "Elders", public_church_center_web_url: null },
        relationships: {},
      },
      {
        type: "Group",
        id: "g3",
        attributes: { name: "Old Study", archived_at: "2022-01-01T00:00:00Z" },
      },
    ],
    included: [
      { type: "GroupType", id: "t1", attributes: { name: "Small Groups" } },
      { type: "Location", id: "l1", attributes: { name: "Room 4" } },
    ],
  };

  it("maps type, location, plain-text description and visibility", () => {
    const { rows } = mapGroupsPage(page);
    expect(rows[0]).toEqual({
      source_id: "g1",
      name: "Young Adults",
      group_type: "Small Groups",
      description: "Tuesdays & pizza",
      schedule: "Tuesdays 7pm",
      location: "Room 4",
      public: "true",
    });
    expect(rows[1]).toMatchObject({ source_id: "g2", public: "false" });
  });

  it("skips archived groups with a reason and leaves them out of the memberships walk", () => {
    const { rows, skipped } = mapGroupsPage(page);
    expect(rows).toHaveLength(2);
    expect(skipped[0]).toContain("archived");
    expect(groupIdsOf(page)).toEqual(["g1", "g2"]);
  });
});

describe("mapMembershipsPage", () => {
  it("links the person and group and keeps the role", () => {
    const { rows } = mapMembershipsPage(
      {
        data: [
          {
            type: "Membership",
            id: "m1",
            attributes: { role: "leader", joined_at: "2023-02-01T00:00:00Z" },
            relationships: { person: { data: { type: "Person", id: "101" } } },
          },
        ],
      },
      "g1",
    );
    expect(rows).toEqual([
      {
        group_source_id: "g1",
        person_source_id: "101",
        role: "leader",
        joined_at: "2023-02-01T00:00:00Z",
      },
    ]);
  });
});

describe("mapDonationsPage", () => {
  const funds = mapFundsPage({
    data: [
      { type: "Fund", id: "f1", attributes: { name: "General" } },
      { type: "Fund", id: "f2", attributes: { name: "Missions" } },
    ],
  });
  const donation = (id: string, attrs: Record<string, unknown>, designationIds: string[]) => ({
    type: "Donation",
    id,
    attributes: {
      received_at: "2024-03-03T15:00:00Z",
      payment_method: "check",
      payment_check_number: "1042",
      payment_status: "succeeded",
      refunded: false,
      ...attrs,
    },
    relationships: {
      person: { data: { type: "Person", id: "101" } },
      designations: { data: designationIds.map((d) => ({ type: "Designation", id: d })) },
    },
  });
  const page: JsonApiPage = {
    data: [
      donation("d1", {}, ["x1"]),
      donation("d2", {}, ["x2", "x3"]),
      donation("d3", { refunded: true }, ["x4"]),
      donation("d4", { payment_status: "failed" }, ["x5"]),
      donation("d5", {}, []),
    ],
    included: [
      {
        type: "Designation",
        id: "x1",
        attributes: { amount_cents: 5000 },
        relationships: { fund: { data: { type: "Fund", id: "f1" } } },
      },
      {
        type: "Designation",
        id: "x2",
        attributes: { amount_cents: 3000 },
        relationships: { fund: { data: { type: "Fund", id: "f1" } } },
      },
      {
        type: "Designation",
        id: "x3",
        attributes: { amount_cents: 2000 },
        relationships: { fund: { data: { type: "Fund", id: "f2" } } },
      },
    ],
  };
  const { rows, skipped } = mapDonationsPage(page, funds);

  it("keeps the plain Donation ID for a single-fund gift (matches a CSV import)", () => {
    expect(rows[0]).toEqual({
      source_id: "d1",
      person_source_id: "101",
      amount: "5000",
      fund: "General",
      received_at: "2024-03-03T15:00:00Z",
      payment_method: "check",
      check_number: "1042",
    });
  });

  it("splits a multi-fund gift into one row per designation", () => {
    expect(rows.slice(1).map((r) => [r.source_id, r.fund, r.amount])).toEqual([
      ["d2:x2", "General", "3000"],
      ["d2:x3", "Missions", "2000"],
    ]);
  });

  it("skips refunded, failed and undesignated gifts with reasons", () => {
    expect(rows).toHaveLength(3);
    expect(skipped).toHaveLength(3);
    expect(skipped[0]).toContain("refunded");
    expect(skipped[1]).toContain("failed");
    expect(skipped[2]).toContain("no fund");
  });
});

describe("mapCheckinsPage", () => {
  it("maps event, room and code, and skips guests with no person", () => {
    const { rows, skipped } = mapCheckinsPage({
      data: [
        {
          type: "CheckIn",
          id: "c1",
          attributes: { created_at: "2024-05-05T14:00:00Z", security_code: "XY7" },
          relationships: {
            person: { data: { type: "Person", id: "102" } },
            event: { data: { type: "Event", id: "ev1" } },
            locations: { data: [{ type: "Location", id: "loc1" }] },
          },
        },
        {
          type: "CheckIn",
          id: "c2",
          attributes: { created_at: "2024-05-05T14:00:00Z", first_name: "Guest", last_name: "Kid" },
          relationships: { person: { data: null } },
        },
      ],
      included: [
        { type: "Event", id: "ev1", attributes: { name: "Sunday Kids" } },
        { type: "Location", id: "loc1", attributes: { name: "Preschool" } },
      ],
    });
    expect(rows).toEqual([
      {
        source_id: "c1",
        person_source_id: "102",
        checked_in_at: "2024-05-05T14:00:00Z",
        event: "Sunday Kids",
        location: "Preschool",
        security_code: "XY7",
      },
    ]);
    expect(skipped[0]).toContain("Guest Kid");
  });
});

describe("helpers", () => {
  it("identity mapping satisfies every kind's required fields", () => {
    for (const kind of API_IMPORT_KINDS)
      expect(missingRequired(kind, identityMapping(kind))).toEqual([]);
  });

  it("only sends credentials to Planning Center's API host over https", () => {
    expect(isPcoApiUrl("https://api.planningcenteronline.com/people/v2/people?offset=100")).toBe(
      true,
    );
    expect(isPcoApiUrl("http://api.planningcenteronline.com/people/v2")).toBe(false);
    expect(isPcoApiUrl("https://api.planningcenteronline.com.evil.test/people")).toBe(false);
    expect(isPcoApiUrl("https://evil.test/?u=https://api.planningcenteronline.com")).toBe(false);
    expect(isPcoApiUrl("not a url")).toBe(false);
  });

  it("strips HTML descriptions", () => {
    expect(stripHtml("<p>One</p><p>Two &amp; three</p>")).toBe("One\nTwo & three");
  });

  it("explains auth failures in plain words", () => {
    expect(pcoErrorMessage(401, "People")).toContain("App ID and Secret");
    expect(pcoErrorMessage(403, "Giving")).toContain("no access to Giving");
  });
});
