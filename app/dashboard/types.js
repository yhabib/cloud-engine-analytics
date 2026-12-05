// @ts-check
// Shared typedefs for the dashboard. JSDoc only: no runtime code.

/** @typedef {{ views: number, sessions: number, visitors: number, bounces: number }} Count */
/** @typedef {{ key: string, views: number, sessions: number, visitors: number }} Row */
/** @typedef {Count & { day: number }} DayRow */
/** @typedef {Count & { hour: number }} HourRow */
/** @typedef {{ name: string, count: number }} EventRow */
/** @typedef {{ minute: number, views: number, visitors: number }} MinuteRow */
/**
 * @typedef {{
 *   site: string, from: number, to: number, total: Count, days: DayRow[],
 *   paths: Row[], referrers: Row[], utmSources: Row[], devices: Row[],
 *   browsers: Row[], oses: Row[], languages: Row[], timeZones: Row[],
 *   events: EventRow[]
 * }} Stats
 */
/** @typedef {{ live: number, minutes: MinuteRow[] }} Realtime */
/** @typedef {{ id: string, origins: string[], isPublic: boolean }} SiteInfo */
/** @typedef {{ site: string, hours: HourRow[] }} SiteHours */
/** @typedef {import("@icp-sdk/core/agent").Identity} Identity */
/**
 * @typedef {{
 *   stats(site: string, from: number, to: number): Promise<Stats>,
 *   hourly(site: string, fromHour: number, toHour: number): Promise<HourRow[]>,
 *   overview(fromHour: number, toHour: number): Promise<SiteHours[]>,
 *   realtime(site: string): Promise<Realtime>,
 *   live(site: string): Promise<number>,
 *   listSites(): Promise<SiteInfo[]>,
 *   listPublicSites(): Promise<string[]>,
 *   addSite(id: string, origins: string[]): Promise<void>,
 *   removeSite(id: string): Promise<void>,
 *   setSitePublic(id: string, isPublic: boolean): Promise<void>,
 *   deleteSiteData(id: string): Promise<void>,
 *   getOwners(): Promise<string[]>,
 *   addOwner(principal: string): Promise<void>,
 *   removeOwner(principal: string): Promise<void>
 * }} Client
 */
/**
 * @typedef {{
 *   isAuthenticated(): boolean,
 *   identity(): Identity | null,
 *   principal(): string | null,
 *   login(): Promise<void>,
 *   logout(): Promise<void>
 * }} Auth
 */

export {};
