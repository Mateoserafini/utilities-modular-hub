import type { Request, Response } from 'express';
import type { MeResponse, ModuleKey } from '@hub/shared';
import { getUserId } from '../../shared/middleware/auth-jwt';
import * as service from './users.service';

function send(res: Response, data: MeResponse['data']): void {
  const body: MeResponse = { data };
  res.json(body);
}

export async function getMe(req: Request, res: Response): Promise<void> {
  send(res, await service.getMe(getUserId(req)));
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  send(res, await service.updateMe(getUserId(req), req.body));
}

export async function toggleModule(req: Request, res: Response): Promise<void> {
  const key = req.params.moduleKey as ModuleKey;
  send(res, await service.setModuleEnabled(getUserId(req), key, req.body.enabled));
}
