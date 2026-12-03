/**
 * @typedef {import('../milestone')} Milestone
 */

/**
 * @typedef {object} meta
 * @prop {'import'|'email'} [reason]
 * @prop {number} [currentValue]
 */

/**
 * @typedef {import('@tryghost/logging').GhostLogger} logging
 */

/**
 * @typedef {object} ISlackNotifications
 * @param {logging} logging
 * @param {URL} siteUrl
 * @param {URL} webhookUrl
 * @prop {Object.<Milestone, ?meta>} notifyMilestoneReceived
 * @prop {(slackData: object, url: URL) => Promise<void>} send
 */

/**
 * @typedef {object} config
 * @prop {boolean} isEnabled
 * @prop {URL} webhookUrl
 * @prop {number} minThreshold
 */

module.exports = class SlackNotificationsService {
  /** @type {import('@tryghost/logging').GhostLogger} */
  #logging;

  /** @type {config} */
  #config;

  /** @type {ISlackNotifications} */
  #slackNotifications;

  /**
   *
   * @param {object} deps
   * @param {config} deps.config
   * @param {import('@tryghost/logging').GhostLogger} deps.logging
   * @param {ISlackNotifications} deps.slackNotifications
   */
  constructor(deps) {
    this.#logging = deps.logging;
    this.#config = deps.config;
    this.#slackNotifications = deps.slackNotifications;
  }

  /**
   *
   * @param {import('../milestone-created-event').MilestoneCreatedEventPayload} event
   *
   * @returns {Promise<void>}
   */
  async handleMilestoneCreated(event) {
    if (
      event.milestone &&
      this.#config.isEnabled &&
      this.#config.webhookUrl &&
      this.#config.minThreshold < event.milestone.value
    ) {
      try {
        await this.#slackNotifications.notifyMilestoneReceived(event);
      } catch (error) {
        this.#logging.error(error);
      }
    }
  }
};
