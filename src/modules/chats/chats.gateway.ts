import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { Types } from 'mongoose';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { TokenService } from '../../common/service/token.service';
import { AccountStatus, IAuthenticatedUser, RoleSlug } from '../../common/types';
import { ChatsService } from './chats.service';

@WebSocketGateway({
  namespace: '/chats',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class ChatsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(ChatsGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly tokenService: TokenService,
    private readonly chatsService: ChatsService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async handleConnection(client: Socket) {
    const user = await this.resolveClientUser(client);
    if (!user) {
      client.disconnect();
    }
  }

  private resolveClientUser(
    client: Socket,
  ): Promise<IAuthenticatedUser | undefined> {
    if (client.data.user) {
      return Promise.resolve(client.data.user as IAuthenticatedUser);
    }
    if (!client.data._authPromise) {
      client.data._authPromise = this.authenticateClient(client);
    }
    return client.data._authPromise as Promise<IAuthenticatedUser | undefined>;
  }

  private async authenticateClient(
    client: Socket,
  ): Promise<IAuthenticatedUser | undefined> {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        (client.handshake.headers?.authorization as string | undefined)
          ?.replace(/^Bearer\s+/i, '')
          .trim() ||
        this.parseCookie(client.handshake.headers?.cookie, 'access_token');

      if (!token) return undefined;

      const decoded = this.tokenService.verifyAccessToken(token);
      if (!Types.ObjectId.isValid(decoded.sub)) return undefined;

      const user = await this.connection.collection('users').findOne({
        _id: new Types.ObjectId(decoded.sub),
        isDeleted: { $ne: true },
        blocked: { $ne: true },
        status: AccountStatus.ACTIVE,
      });

      if (!user) return undefined;

      const socketUser: IAuthenticatedUser = {
        _id: user._id.toString(),
        email: String(user.email),
        name: String(user.name),
        role: user.role as RoleSlug,
        pharmacyId: user.pharmacyId ? user.pharmacyId.toString() : undefined,
        permissions: [],
        status: user.status as AccountStatus,
      };
      client.data.user = socketUser;
      await client.join(`user:${socketUser._id}`);
      return socketUser;
    } catch {
      return undefined;
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  @SubscribeMessage('join_thread')
  async handleJoinThread(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: string },
  ) {
    const user = await this.resolveClientUser(client);
    if (!user || !payload?.chatId) {
      return { ok: false, error: 'Unauthorized or invalid chatId' };
    }

    try {
      await this.chatsService.assertParticipantAccess(user, payload.chatId);
      await client.join(`chat:${payload.chatId}`);
      return { ok: true, chatId: payload.chatId };
    } catch {
      return { ok: false, error: 'Access denied to chat thread' };
    }
  }

  emitMessageReceived(chatId: string, message: unknown) {
    if (this.server) {
      this.server.to(`chat:${chatId}`).emit('message_received', message);
    }
  }

  private parseCookie(
    cookieHeader: string | undefined,
    name: string,
  ): string | undefined {
    if (!cookieHeader) return undefined;
    for (const part of cookieHeader.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === name) return decodeURIComponent(v.join('='));
    }
    return undefined;
  }
}
