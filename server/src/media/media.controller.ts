import { Controller, Get, Headers, NotFoundException, Param, Res } from "@nestjs/common";
import { MediaService } from "./media.service";

type MediaResponse = {
  statusCode: number;
  setHeader(name: string, value: string | number): unknown;
  end(body?: Buffer): unknown;
};

const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";

@Controller("media")
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Get(":file")
  async file(
    @Param("file") file: string,
    @Headers("if-none-match") ifNoneMatch: string | undefined,
    @Res() response: MediaResponse,
  ) {
    const key = /^([a-f0-9]{32})\.webp$/.exec(file)?.[1];
    if (!key) throw new NotFoundException("Изображение не найдено");
    const etag = `"${key}"`;
    // The URL is derived from the file contents, so a matching tag is enough
    // to answer without touching the database.
    if (ifNoneMatch?.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag)) {
      response.statusCode = 304;
      response.setHeader("Cache-Control", IMMUTABLE_CACHE);
      response.setHeader("ETag", etag);
      response.end();
      return;
    }
    const image = await this.media.read(key);
    if (!image) throw new NotFoundException("Изображение не найдено");
    response.statusCode = 200;
    response.setHeader("Content-Type", image.contentType);
    response.setHeader("Content-Length", image.data.length);
    response.setHeader("Cache-Control", IMMUTABLE_CACHE);
    response.setHeader("ETag", etag);
    response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(image.data);
  }
}
