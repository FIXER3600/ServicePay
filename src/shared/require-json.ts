import type { RequestHandler } from "express";
import { AppError } from "./app-error";

export const requireJson: RequestHandler = (req, _res, next) => {
  if (!req.is("application/json")) {
    next(new AppError(415, "JSON_REQUIRED", "Envie Content-Type: application/json e um corpo JSON."));
    return;
  }
  next();
};