import { expect, test } from "vitest";

import { passwordLink, readPasswordLink } from "./password-link.ts";

test.each(["ada", "ada.lovelace", "a-b_c.d"])("the link of %s can be read again", (username) => {
  const secret = "Ab-_9";
  const url = new URL(passwordLink("https://calendar.example.org", { username, secret }));

  expect(url.pathname + url.search).toBe("/login/password");
  expect(readPasswordLink(url.hash)).toEqual({ username, secret });
});

test.each(["", "#", "#ada", "#ada.", "#.secret", "#ada.sec ret"])("%o is no link", (hash) => {
  expect(readPasswordLink(hash)).toBeNull();
});
