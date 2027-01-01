import { publicApp } from "../../../../src/api/public-app.ts";

export const GET = (request: Request) => publicApp.fetch(request);
