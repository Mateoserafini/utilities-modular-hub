import type { Request, Response } from 'express';
import { categoryListQuerySchema } from '@hub/shared';
import { getUserId } from '../../shared/middleware/auth-jwt';
import * as service from './categories.service';

const idOf = (req: Request) => String(req.params.id);

export async function list(req: Request, res: Response): Promise<void> {
  const { type } = categoryListQuerySchema.parse(req.query);
  res.json({ data: await service.listCategories(getUserId(req), type) });
}

export async function create(req: Request, res: Response): Promise<void> {
  res.status(201).json({ data: await service.createCategory(getUserId(req), req.body) });
}

export async function update(req: Request, res: Response): Promise<void> {
  res.json({ data: await service.updateCategory(getUserId(req), idOf(req), req.body) });
}

export async function remove(req: Request, res: Response): Promise<void> {
  res.json({ data: await service.deleteCategory(getUserId(req), idOf(req)) });
}
