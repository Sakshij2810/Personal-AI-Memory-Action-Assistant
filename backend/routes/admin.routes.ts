import express from "express";
import {
  getAdminOverview,
  getAdminUsers,
} from "../controllers/admin.controller.js";

const adminRouter = express.Router();

adminRouter.get("/overview", getAdminOverview);
adminRouter.get("/users", getAdminUsers);

export default adminRouter;
