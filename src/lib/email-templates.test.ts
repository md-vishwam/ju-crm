import { describe, expect, it } from "vitest";
import { esc, inviteEmail, layout, resetEmail, signinCodeEmail } from "./email-templates";

describe("email templates", () => {
  it("escapes everything a person typed", () => {
    const m = inviteEmail(`<script>alert(1)</script> & "Ravi"`, "https://crm.example/reset?token=abc");
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Ravi&quot;");
    expect(esc(`<a href='x'>`)).toBe("&lt;a href=&#39;x&#39;&gt;");
  });

  it("puts the link in both the HTML and the text version", () => {
    const url = "https://crm.example/reset?token=abc_DEF-123";
    for (const m of [resetEmail("Asha", url), inviteEmail("Asha", url)]) {
      expect(m.html).toContain(`href="${url}"`);
      expect(m.text).toContain(url);
    }
  });

  it("shows the sign-in code in the subject and the body", () => {
    const m = signinCodeEmail("Pathik", "042917");
    expect(m.subject).toContain("042917");
    expect(m.text).toContain("042917");
    expect(m.html).toContain("042917");
  });

  it("leaves out the button and footer when there are none", () => {
    const m = layout({ brand: "JU", heading: "Hello", lines: ["One line"] });
    expect(m.html).not.toContain("<a href");
    expect(m.text).toBe("Hello\n\nOne line");
  });
});
