// ============================================================
// @ottabase/notifications - Manager Tests
// ============================================================

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationManager } from '../manager';
import type { Notification, NotificationChannelHandler, SendResult } from '../types';

// Mock email channel
class MockEmailChannel implements NotificationChannelHandler {
    name = 'email' as const;
    sentNotifications: Notification[] = [];

    async send(notification: Notification): Promise<SendResult> {
        this.sentNotifications.push(notification);
        return {
            success: true,
            messageId: notification.id,
            metadata: { provider: 'mock-email' },
        };
    }

    async isAvailable(): Promise<boolean> {
        return true;
    }

    reset() {
        this.sentNotifications = [];
    }
}

// Mock websocket channel
class MockWebSocketChannel implements NotificationChannelHandler {
    name = 'websocket' as const;
    sentNotifications: Notification[] = [];

    async send(notification: Notification): Promise<SendResult> {
        this.sentNotifications.push(notification);
        return {
            success: true,
            messageId: notification.id,
            metadata: { provider: 'mock-websocket' },
        };
    }

    async isAvailable(): Promise<boolean> {
        return true;
    }

    reset() {
        this.sentNotifications = [];
    }
}

describe('NotificationManager', () => {
    let manager: NotificationManager;
    let emailChannel: MockEmailChannel;
    let wsChannel: MockWebSocketChannel;

    beforeEach(() => {
        manager = new NotificationManager({
            defaultChannels: ['email'],
        });

        emailChannel = new MockEmailChannel();
        wsChannel = new MockWebSocketChannel();

        manager.registerChannel(emailChannel);
        manager.registerChannel(wsChannel);

        emailChannel.reset();
        wsChannel.reset();
    });

    describe('notify', () => {
        it('should send notification via default channel', async () => {
            const results = await manager.notify({
                recipient: {
                    userId: '123',
                    email: 'user@test.com',
                },
                payload: {
                    title: 'Test Notification',
                    message: 'This is a test',
                },
            });

            expect(results).toHaveLength(1);
            expect(results[0].success).toBe(true);
            expect(emailChannel.sentNotifications).toHaveLength(1);
            expect(wsChannel.sentNotifications).toHaveLength(0);
        });

        it('should send notification via multiple channels', async () => {
            const results = await manager.notify({
                recipient: {
                    userId: '123',
                    email: 'user@test.com',
                    channels: ['email', 'websocket'],
                },
                payload: {
                    title: 'Multi-Channel Test',
                    message: 'Sent to multiple channels',
                },
            });

            expect(results).toHaveLength(2);
            expect(emailChannel.sentNotifications).toHaveLength(1);
            expect(wsChannel.sentNotifications).toHaveLength(1);
        });

        it('should set correct notification properties', async () => {
            await manager.notify({
                recipient: {
                    userId: '123',
                    email: 'user@test.com',
                },
                payload: {
                    title: 'Test Title',
                    message: 'Test Message',
                    category: 'test',
                    actionUrl: 'https://test.com',
                    actionText: 'Click Here',
                    metadata: { key: 'value' },
                },
                options: {
                    priority: 'high',
                },
            });

            const sent = emailChannel.sentNotifications[0];
            expect(sent.payload.title).toBe('Test Title');
            expect(sent.payload.message).toBe('Test Message');
            expect(sent.payload.category).toBe('test');
            expect(sent.payload.actionUrl).toBe('https://test.com');
            expect(sent.payload.actionText).toBe('Click Here');
            expect(sent.payload.metadata).toEqual({ key: 'value' });
            expect(sent.options?.priority).toBe('high');
        });

        it('should generate unique notification IDs', async () => {
            await manager.notify({
                recipient: { userId: '1', email: 'user1@test.com' },
                payload: { title: 'Test 1', message: 'Message 1' },
            });

            await manager.notify({
                recipient: { userId: '2', email: 'user2@test.com' },
                payload: { title: 'Test 2', message: 'Message 2' },
            });

            const id1 = emailChannel.sentNotifications[0].id;
            const id2 = emailChannel.sentNotifications[1].id;

            expect(id1).toBeDefined();
            expect(id2).toBeDefined();
            expect(id1).not.toBe(id2);
        });
    });

    describe('channel management', () => {
        it('should register channels', () => {
            expect(manager.hasChannel('email')).toBe(true);
            expect(manager.hasChannel('websocket')).toBe(true);
        });

        it('should get registered channels', () => {
            const channels = manager.getChannels();
            expect(channels).toContain('email');
            expect(channels).toContain('websocket');
        });

        it('should handle missing channels gracefully', async () => {
            const results = await manager.notify({
                recipient: {
                    userId: '123',
                    email: 'user@test.com',
                    channels: ['email', 'push'] as any,
                },
                payload: {
                    title: 'Test',
                    message: 'Test message',
                },
            });

            expect(results).toHaveLength(2);
            expect(results[0].success).toBe(true); // email
            expect(results[1].success).toBe(false); // push (not registered)
            expect(results[1].error).toContain('not registered');
        });
    });

    describe('async queue notifications', () => {
        it('should dispatch notification to queue when async option is enabled', async () => {
            const dispatchedJobs: any[] = [];
            const mockQueue = {
                async dispatch(queueName: string, payload: any, options?: any) {
                    dispatchedJobs.push({ queueName, payload, options });
                    return { success: true as const };
                },
            };

            manager.setQueue(mockQueue);

            const results = await manager.notify({
                recipient: {
                    userId: '123',
                    email: 'user@test.com',
                },
                payload: {
                    title: 'Async Test',
                    message: 'This should be queued',
                },
                options: {
                    async: true,
                },
            });

            expect(results).toHaveLength(1);
            expect(results[0].success).toBe(true);
            expect(results[0].metadata?.async).toBe(true);
            expect(dispatchedJobs).toHaveLength(1);
            expect(dispatchedJobs[0].queueName).toBe('notifications');
            expect(dispatchedJobs[0].payload.notification).toBeDefined();
            expect(dispatchedJobs[0].payload.channel).toBe('email');
        });

        it('says which channel the queue refused, and queues each on its own', async () => {
            const dispatch = vi.fn(async (_type: string, job: { channel: string }) =>
                job.channel === 'email'
                    ? { success: false as const, error: new Error('Queue is full') }
                    : { success: true as const },
            );
            manager.setQueue({ dispatch });

            const results = await manager.notify({
                recipient: { userId: '123', email: 'user@test.com' },
                payload: { title: 'T', message: 'M' },
                options: { async: true, channels: ['email', 'websocket'] },
            });

            expect(results).toEqual([
                { success: false, error: 'Queue is full' },
                expect.objectContaining({ success: true, metadata: { async: true, channel: 'websocket' } }),
            ]);
            expect(dispatch.mock.calls.map(([, job]) => job.channel)).toEqual(['email', 'websocket']);
        });

        it('sends again only on the channel that failed', async () => {
            const { createNotificationQueueHandler } = await import('../queue');
            const jobs: any[] = [];
            manager.setQueue({
                dispatch: async (_type: string, payload: any) => {
                    jobs.push({ payload });
                    return { success: true as const };
                },
            });
            await manager.notify({
                recipient: { userId: '123', email: 'user@test.com' },
                payload: { title: 'T', message: 'M' },
                options: { async: true, channels: ['email', 'websocket'] },
            });

            // The queue: every job runs, and one that throws runs once more
            const live = vi.spyOn(wsChannel, 'send').mockResolvedValueOnce({ success: false, error: 'Room is down' });
            const handler = createNotificationQueueHandler(manager);
            for (const job of jobs) await handler(job).catch(() => handler(job));

            expect(live).toHaveBeenCalledTimes(2);
            expect(emailChannel.sentNotifications).toHaveLength(1);
        });

        it('should return error when async is enabled but queue is not configured', async () => {
            const results = await manager.notify({
                recipient: {
                    userId: '123',
                    email: 'user@test.com',
                },
                payload: {
                    title: 'Async Test',
                    message: 'This should fail',
                },
                options: {
                    async: true,
                },
            });

            expect(results).toHaveLength(1);
            expect(results[0].success).toBe(false);
            expect(results[0].error).toContain('Queue not configured');
        });
    });

    describe('queue handler integration', () => {
        it('should process queued notifications via queue handler', async () => {
            const { createNotificationQueueHandler } = await import('../queue');

            const handler = createNotificationQueueHandler(manager);

            const job = {
                payload: {
                    notification: {
                        id: 'test-123',
                        recipient: {
                            userId: '123',
                            email: 'user@test.com',
                        },
                        payload: {
                            title: 'Queue Test',
                            message: 'Processed from queue',
                        },
                        options: {
                            priority: 'normal' as const,
                        },
                        status: 'pending' as const,
                        createdAt: new Date(),
                    },
                    channel: 'email' as const,
                },
            };

            await handler(job);

            expect(emailChannel.sentNotifications).toHaveLength(1);
            expect(wsChannel.sentNotifications).toHaveLength(0);
            expect(emailChannel.sentNotifications[0].payload.title).toBe('Queue Test');
        });

        it('should throw error when channel send fails to trigger retry', async () => {
            const { createNotificationQueueHandler } = await import('../queue');

            // Create a failing channel
            const failingChannel = {
                name: 'websocket' as const,
                async send(): Promise<SendResult> {
                    return {
                        success: false,
                        error: 'Intentional failure',
                    };
                },
                async isAvailable() {
                    return true;
                },
            };

            manager.registerChannel(failingChannel);

            const handler = createNotificationQueueHandler(manager);

            const job = {
                payload: {
                    notification: {
                        id: 'test-456',
                        recipient: {
                            userId: '123',
                            email: 'user@test.com',
                        },
                        payload: {
                            title: 'Fail Test',
                            message: 'This will fail',
                        },
                        options: {
                            priority: 'normal' as const,
                        },
                        status: 'pending' as const,
                        createdAt: new Date(),
                    },
                    channel: 'websocket' as const,
                },
            };

            // Should throw to allow queue retry
            await expect(handler(job)).rejects.toThrow('Intentional failure');
        });

        it('dispatchNotification queues one job for each channel, and throws when the queue refuses', async () => {
            const { dispatchNotification } = await import('../queue');
            const notification = { recipient: { userId: '1' }, payload: { title: 'T', message: 'M' } };
            const dispatch = vi.fn().mockResolvedValue({ success: true });
            await dispatchNotification({ dispatch }, { notification, channels: ['email', 'websocket'] }, { delay: 60 });
            expect(dispatch.mock.calls).toEqual([
                ['notifications', { notification, channel: 'email' }, { delay: 60 }],
                ['notifications', { notification, channel: 'websocket' }, { delay: 60 }],
            ]);

            dispatch.mockResolvedValue({ success: false, error: new Error('Queue is full') });
            await expect(dispatchNotification({ dispatch }, { notification, channels: ['email'] })).rejects.toThrow(
                'Queue is full',
            );

            // One refused: the other still goes, and the error says which to try again
            dispatch.mockClear();
            dispatch.mockImplementation(async (_type: string, job: { channel: string }) =>
                job.channel === 'email' ? { success: false, error: new Error('Queue is full') } : { success: true },
            );
            await expect(
                dispatchNotification({ dispatch }, { notification, channels: ['email', 'websocket'] }),
            ).rejects.toMatchObject({ name: 'NotificationDispatchError', channels: ['email'] });
            expect(dispatch).toHaveBeenCalledTimes(2);
        });
    });
});
