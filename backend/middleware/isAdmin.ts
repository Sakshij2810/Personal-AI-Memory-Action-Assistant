import type { Request, Response, NextFunction } from "express";
import { isAdminEmail } from "../lib/admin.js";

export const isAdmin = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const user = req.user;

  if (!user || !isAdminEmail(user.email, user.email_verified)) {
    return res.status(403).json({
      success: false,
      message: "Admin access is required.",
    });
  }

  return next();
};
