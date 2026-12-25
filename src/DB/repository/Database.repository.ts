import {
  ClientSession,
  Model,
  PopulateOptions,
  QueryFilter,
  SortOrder,
  UpdateQuery,
} from 'mongoose';
import { PaginatedResult } from '../../common/types';

export abstract class DataBaseRepository<TDocument> {
  constructor(protected readonly model: Model<TDocument>) {}

  async create(
    data: Partial<TDocument>,
    session?: ClientSession,
  ): Promise<TDocument> {
    if (session) {
      const [created] = await this.model.create([data as never], { session });
      return created;
    }
    return this.model.create(data as never);
  }

  async findOne(options: {
    filter?: QueryFilter<TDocument>;
    select?: string;
    populate?: PopulateOptions | PopulateOptions[];
    session?: ClientSession;
  }): Promise<TDocument | null> {
    let query = this.model.findOne(options.filter ?? {});
    if (options.select) query = query.select(options.select);
    if (options.populate) query = query.populate(options.populate);
    if (options.session) query = query.session(options.session);
    return query.exec();
  }

  async findById(options: {
    id: string;
    select?: string;
    populate?: PopulateOptions | PopulateOptions[];
    session?: ClientSession;
  }): Promise<TDocument | null> {
    return this.findOne({
      filter: { _id: options.id } as QueryFilter<TDocument>,
      select: options.select,
      populate: options.populate,
      session: options.session,
    });
  }

  async find(options: {
    filter?: QueryFilter<TDocument>;
    select?: string;
    populate?: PopulateOptions | PopulateOptions[];
    sort?: Record<string, SortOrder>;
    limit?: number;
    session?: ClientSession;
  } = {}): Promise<TDocument[]> {
    let query = this.model.find(options.filter ?? {});
    if (options.select) query = query.select(options.select);
    if (options.populate) query = query.populate(options.populate);
    if (options.sort) query = query.sort(options.sort);
    if (options.limit) query = query.limit(options.limit);
    if (options.session) query = query.session(options.session);
    return query.exec();
  }

  async paginate(options: {
    filter?: QueryFilter<TDocument>;
    select?: string;
    populate?: PopulateOptions | PopulateOptions[];
    sort?: Record<string, SortOrder>;
    page?: number;
    limit?: number;
  } = {}): Promise<PaginatedResult<TDocument>> {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(100, Math.max(1, options.limit ?? 12));
    const filter = options.filter ?? {};
    const skip = (page - 1) * limit;

    let query = this.model.find(filter);
    if (options.select) query = query.select(options.select);
    if (options.populate) query = query.populate(options.populate);
    if (options.sort) {
      query = query.sort(options.sort);
    } else {
      query = query.sort({ createdAt: -1 });
    }

    const [total, items] = await Promise.all([
      this.model.countDocuments(filter),
      query.skip(skip).limit(limit).exec(),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async updateOne(options: {
    filter: QueryFilter<TDocument>;
    update: UpdateQuery<TDocument>;
    session?: ClientSession;
  }) {
    return this.model.updateOne(
      options.filter,
      options.update,
      options.session ? { session: options.session } : undefined,
    );
  }

  async findOneAndUpdate(options: {
    filter: QueryFilter<TDocument>;
    update: UpdateQuery<TDocument>;
    sort?: Record<string, SortOrder>;
    populate?: PopulateOptions | PopulateOptions[];
    session?: ClientSession;
    upsert?: boolean;
  }): Promise<TDocument | null> {
    let query = this.model.findOneAndUpdate(options.filter, options.update, {
      returnDocument: 'after',
      upsert: options.upsert ?? false,
      sort: options.sort,
      session: options.session,
    });
    if (options.populate) {
      query = query.populate(options.populate);
    }
    return query.exec();
  }

  async updateMany(options: {
    filter: QueryFilter<TDocument>;
    update: UpdateQuery<TDocument>;
    session?: ClientSession;
  }) {
    return this.model.updateMany(
      options.filter,
      options.update,
      options.session ? { session: options.session } : undefined,
    );
  }

  async deleteOne(
    filter: QueryFilter<TDocument>,
    session?: ClientSession,
  ): Promise<{ deletedCount?: number }> {
    return this.model.deleteOne(filter, session ? { session } : undefined);
  }

  async deleteMany(
    filter: QueryFilter<TDocument>,
    session?: ClientSession,
  ): Promise<{ deletedCount?: number }> {
    return this.model.deleteMany(filter, session ? { session } : undefined);
  }

  async bulkWrite(operations: any[], options?: any) {
    return this.model.bulkWrite(operations, options);
  }

  async countDocuments(filter: QueryFilter<TDocument> = {}): Promise<number> {
    return this.model.countDocuments(filter);
  }
}
