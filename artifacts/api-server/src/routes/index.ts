import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import organisationsRouter from "./organisations";
import engagementsRouter from "./engagements";
import discoveryRouter from "./discovery";
import captureRouter from "./capture";
import analysisRouter from "./analysis";
import designRouter from "./design";
import planRouter from "./plan";
import enableRouter from "./enable";
import implementRouter from "./implement";
import measureRouter from "./measure";
import invitationsRouter from "./invitations";
import settingsRouter from "./settings";
import chatRouter from "./chat";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(usersRouter);
router.use(organisationsRouter);
router.use(engagementsRouter);
router.use(discoveryRouter);
router.use(captureRouter);
router.use(analysisRouter);
router.use(designRouter);
router.use(planRouter);
router.use(enableRouter);
router.use(implementRouter);
router.use(measureRouter);
router.use(invitationsRouter);
router.use(settingsRouter);
router.use(chatRouter);

export default router;
