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
import reportRouter from "./report";
import assistRouter from "./assist";
import issuesRouter from "./issues";
import normalisedEventsRouter from "./normalised-events";
import evalRouter from "./eval";
import freshnessRouter from "./freshness";
import disclaimersRouter from "./disclaimers";
import automateRouter from "./automate";
import tracesRouter from "./traces";

const router: IRouter = Router();

// Public and lightly-guarded routes must come before any sub-router that has
// a blanket router.use(requireAuth) — those intercept every unmatched request.
router.use(healthRouter);
router.use(authRouter);
router.use(settingsRouter);
router.use(invitationsRouter);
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
router.use(chatRouter);
router.use(reportRouter);
router.use(assistRouter);
router.use(issuesRouter);
router.use(normalisedEventsRouter);
router.use(evalRouter);
router.use(freshnessRouter);
router.use(disclaimersRouter);
router.use(automateRouter);
router.use(tracesRouter);

export default router;
