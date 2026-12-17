import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./ui";

describe("Button", () => {
  it("renders its label", () => {
    render(<Button>Start workout</Button>);
    expect(screen.getByRole("button", { name: "Start workout" })).toBeTruthy();
  });
});
