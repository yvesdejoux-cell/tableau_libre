import { describe, expect, it } from "vitest";
import { relayedEmbed } from "./youtubeRelay";

const YT = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0";

describe("relayedEmbed", () => {
  it("laisse l'adresse sans relais", () => {
    expect(relayedEmbed(YT, null)).toBe(YT);
    expect(relayedEmbed("https://player.vimeo.com/video/1", 4000)).toBe("https://player.vimeo.com/video/1");
  });
  it("passe YouTube par le relais", () => {
    expect(relayedEmbed(YT, 4000)).toBe("http://127.0.0.1:4000/youtube/dQw4w9WgXcQ");
    expect(relayedEmbed(`${YT}&start=42`, 4000)).toBe("http://127.0.0.1:4000/youtube/dQw4w9WgXcQ?start=42");
  });
  it("attend le port", () => {
    expect(relayedEmbed(YT, undefined)).toBe("about:blank");
  });
});
