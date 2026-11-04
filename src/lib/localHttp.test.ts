import { describe, expect, it } from "vitest";
import { relayedEmbed, servedMediaSrc } from "./localHttp";

const YT = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0";
const S = { port: 4000, token: "abc" };

describe("relayedEmbed", () => {
  it("laisse l'adresse sans serveur", () => {
    expect(relayedEmbed(YT, null)).toBe(YT);
    expect(relayedEmbed("https://player.vimeo.com/video/1", S)).toBe("https://player.vimeo.com/video/1");
  });
  it("passe YouTube par le serveur", () => {
    expect(relayedEmbed(YT, S)).toBe("http://127.0.0.1:4000/youtube/dQw4w9WgXcQ");
    expect(relayedEmbed(`${YT}&start=42`, S)).toBe("http://127.0.0.1:4000/youtube/dQw4w9WgXcQ?start=42");
  });
  it("attend le serveur", () => {
    expect(relayedEmbed(YT, undefined)).toBe("about:blank");
  });
});

describe("servedMediaSrc", () => {
  it("encode tout le chemin", () => {
    expect(servedMediaSrc("/home/y/videos/{a b}.mp4", S)).toBe(
      "http://127.0.0.1:4000/media/abc/%2Fhome%2Fy%2Fvideos%2F%7Ba%20b%7D.mp4"
    );
  });
});
