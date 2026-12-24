import { describe, expect, it } from "vitest";
import {
  canRetainSavedPassword,
  detectQbitCapabilities,
  displayHostLabel,
  normalizeConnectionUrl,
  validateConnectionForm,
} from "../src/renderer/src/lib/connection";

describe("connection normalization & validation", () => {
  it("normalizes host:port, HTTPS, IPv6, and reverse-proxy subpaths", () => {
    expect(normalizeConnectionUrl("192.168.1.10:8080")).toBe("http://192.168.1.10:8080");
    expect(normalizeConnectionUrl("https://nas.local/qb///")).toBe("https://nas.local/qb");
    expect(normalizeConnectionUrl("[fd00::1]:8080")).toBe("http://[fd00::1]:8080");
    expect(displayHostLabel("https://nas.local/qb")).toBe("nas.local/qb");
  });

  it("validates URLs and saved password retention rules", () => {
    const saved = {
      configured: true,
      url: "http://192.168.1.10:8080",
      username: "admin",
      passwordSaved: true,
      bypassProxy: true,
      allowInvalidCerts: false,
    };

    expect(canRetainSavedPassword(saved, "192.168.1.10:8080/", "admin")).toBe(true);
    expect(canRetainSavedPassword(saved, "http://192.168.1.11:8080", "admin")).toBe(false);

    expect(
      validateConnectionForm(saved, {
        url: "192.168.1.10:8080",
        username: "admin",
        password: "",
        bypassProxy: true,
        allowInvalidCerts: false,
      }),
    ).toBe("");

    expect(
      validateConnectionForm(null, {
        url: "ftp://nas.local",
        username: "admin",
        password: "pw",
        bypassProxy: true,
        allowInvalidCerts: false,
      }),
    ).toBe("validation.urlInvalid");

    expect(
      validateConnectionForm(null, {
        url: "http://user:pass@nas.local",
        username: "admin",
        password: "pw",
        bypassProxy: true,
        allowInvalidCerts: false,
      }),
    ).toBe("validation.urlInvalid");
  });

  it("detects qBittorrent 4.x and 5.x capabilities and rejects older releases", () => {
    expect(detectQbitCapabilities("v5.1.2", "2.11.4")).toEqual({
      version: "v5.1.2",
      webapiVersion: "2.11.4",
      major: 5,
    });
    expect(detectQbitCapabilities("v4.6.7", "2.9.3")).toEqual({
      version: "v4.6.7",
      webapiVersion: "2.9.3",
      major: 4,
    });
    expect(detectQbitCapabilities("v3.3.16")).toBeNull();
  });
});
