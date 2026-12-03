// @TODO: Reduce file length and remove the line above

const Offer = require('./domain/models/offer');
const OffersAPI = require('./application/offers-api');

/** @import { OfferCodeChangeEventPayload } from './domain/events/offer-code-change-event' */
/** @import { OfferCreatedEventPayload } from './domain/events/offer-created-event' */

class OffersModule {
  /**
   * @param {OffersAPI} offersAPI
   * @param {import('../../web/shared/dynamic-redirect-manager')} redirectManager
   * @param {any} repository
   */
  constructor(offersAPI, redirectManager, repository) {
    this.api = offersAPI;
    this.repository = repository;
    this.redirectManager = redirectManager;
  }

  /**
   * @returns {Promise<void>}
   */
  async init() {
    const offers = await this.repository.getAll();

    for (const offer of offers) {
      this.redirectManager.addRedirect(`/${offer.code.value}`, `/#/portal/offers/${offer.id}`, {
        permanent: false,
      });
    }
  }

  /**
   * @param {OfferCodeChangeEventPayload} event
   */
  handleOfferCodeChange(event) {
    if (event.previousCode) {
      this.redirectManager.removeRedirect(`/${event.previousCode.value}`);
    }
    this.redirectManager.addRedirect(
      `/${event.currentCode.value}`,
      `/#/portal/offers/${event.offerId}`,
      { permanent: false },
    );
  }

  /**
   * @param {OfferCreatedEventPayload} event
   */
  handleOfferCreated(event) {
    this.redirectManager.addRedirect(
      `/${event.offer.code.value}`,
      `/#/portal/offers/${event.offer.id}`,
      { permanent: false },
    );
  }

  /**
   * @param {object} deps
   * @param {import('../../web/shared/dynamic-redirect-manager')} deps.redirectManager
   * @param {any} deps.repository
   *
   * @returns {OffersModule}
   */
  static create(deps) {
    const offersAPI = new OffersAPI(deps.repository);
    return new OffersModule(offersAPI, deps.redirectManager, deps.repository);
  }

  static Offer = Offer;

  static OffersAPI = OffersAPI;
}

module.exports = OffersModule;
