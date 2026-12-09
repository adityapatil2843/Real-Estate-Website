import express from "express";
import { retrievePropertyContext } from "../controllers/chat.controller.js";

const chatRoutes = express.Router();

chatRoutes.post("/properties/:propertyId/retrieve", retrievePropertyContext);

export default chatRoutes;
