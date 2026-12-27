import { beforeEach, expect, it } from "vitest";
import { codeSentTo, forgetCodeSent, rememberCodeSent } from "./account";

beforeEach(() => localStorage.clear());

it("remembers where a code was sent, for as long as it works", () => {
  expect(codeSentTo()).toBeNull();
  rememberCodeSent("tim@example.com", 0);
  expect(codeSentTo(14 * 60_000)).toBe("tim@example.com");
  expect(codeSentTo(15 * 60_000)).toBeNull();
  forgetCodeSent();
  expect(codeSentTo(0)).toBeNull();
  localStorage.setItem("liftlog.codeSent", "{junk");
  expect(codeSentTo()).toBeNull();
});
