import { describe, expect, it } from "vitest";
import { esc, inviteEmail, layout, resetEmail, signinCodeEmail, customerAnswerEmail, versionEmail } from "./email-templates";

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

  it("writes to a customer with their link, the last day it works, and staff's own words escaped", () => {
    const m = versionEmail({ firstName: "Priya", word: "quote", title: "Kerala & Karnataka <21 nights>", url: "https://crm.example/c/abc/def", lastDay: "19 Jan 2027", message: "As we discussed <today>." });
    expect(m.subject).toBe("Your quote from Journeys Unlimited: Kerala & Karnataka <21 nights>");
    expect(m.html).toContain("Kerala &amp; Karnataka &lt;21 nights&gt;");
    expect(m.html).toContain("As we discussed &lt;today&gt;.");
    expect(m.html).toContain('href="https://crm.example/c/abc/def"');
    expect(m.text).toContain("Open your quote: https://crm.example/c/abc/def");
    expect(m.text).toContain("works until 19 Jan 2027");
    expect(m.text).not.toContain("staff only");
  });

  it("tells staff what a customer answered on their link", () => {
    const m = customerAnswerEmail({ staffName: "Pathik", customer: "Priya Sharma", what: "accepted Quote v2", title: "Kerala", detail: "Option 2: AUD 3,685 per person, AUD 14,740 for 4 people", url: "https://crm.example/inquiries/1#versions" });
    expect(m.subject).toBe("Priya Sharma accepted Quote v2");
    expect(m.text).toContain("Option 2: AUD 3,685 per person, AUD 14,740 for 4 people");
    expect(m.text).toContain("Open the inquiry: https://crm.example/inquiries/1#versions");
  });
});
