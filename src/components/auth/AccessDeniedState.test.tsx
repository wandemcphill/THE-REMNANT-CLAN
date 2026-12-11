/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe("AccessDeniedState", () => {
  it("shows an alert and home action for forbidden admin desks", () => {
    render(
      <AccessDeniedState
        required="clan_admin"
        description="Command center is staff-only."
      />
    );
    expect(screen.getByTestId("access-denied")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("clan admin");
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute(
      "href",
      "/"
    );
  });
});
