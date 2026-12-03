const _ = require('lodash');
const debug = require('@tryghost/debug')('models:base:model-events');
const errors = require('@tryghost/errors');
const ObjectId = require('bson-objectid').default;

const schema = require('../../../data/schema');

// This wires up our model event system
const eventBus = require('../../../../shared/event-bus');
const {
  SettingsAddedEvent,
  SettingsDeletedEvent,
  SettingsEditedEvent,
} = require('../../events/settings-events');
const {
  PostAddedEvent,
  PostDeletedEvent,
  PostEditedEvent,
  PostPublishedEvent,
  PostPublishedEditedEvent,
  PostUnpublishedEvent,
  PostScheduledEvent,
  PostUnscheduledEvent,
  PostRescheduledEvent,
  PostTagAttachedEvent,
  PostTagDetachedEvent,
  PageAddedEvent,
  PageDeletedEvent,
  PageEditedEvent,
  PagePublishedEvent,
  PagePublishedEditedEvent,
  PageUnpublishedEvent,
  PageScheduledEvent,
  PageUnscheduledEvent,
  PageRescheduledEvent,
  PageTagAttachedEvent,
  PageTagDetachedEvent,
} = require('../../events/post-events');
const {
  MemberAddedEvent,
  MemberEditedEvent,
  MemberDeletedEvent,
  MemberLabelAttachedEvent,
  MemberLabelDetachedEvent,
} = require('../../events/member-events');
const {
  TagAddedEvent,
  TagEditedEvent,
  TagDeletedEvent,
  TagAttachedEvent,
  TagDetachedEvent,
} = require('../../events/tag-events');
const {
  UserAddedEvent,
  UserEditedEvent,
  UserDeletedEvent,
  UserActivatedEvent,
  UserActivatedEditedEvent,
  UserDeactivatedEvent,
  UserAttachedEvent,
  UserDetachedEvent,
  LabelAddedEvent,
  LabelEditedEvent,
  LabelDeletedEvent,
  LabelAttachedEvent,
  LabelDetachedEvent,
  EmailAddedEvent,
  EmailEditedEvent,
  EmailDeletedEvent,
  WebhookAddedEvent,
  WebhookEditedEvent,
  WebhookDeletedEvent,
  IntegrationAddedEvent,
  CommentAddedEvent,
  CommentLikeAddedEvent,
  CommentReportAddedEvent,
} = require('../../events/model-events');

const buildModelPayload = (model, options) => ({
  model,
  options: options ?? {},
});

const MODEL_EVENTS = {
  'settings.added': {
    event: SettingsAddedEvent,
    buildPayload: (model, options) => ({
      key: model.attributes.key ?? model.get('key'),
      model,
      options,
    }),
  },
  'settings.deleted': {
    event: SettingsDeletedEvent,
    buildPayload: (model, options) => ({
      key: model._previousAttributes?.key ?? model.attributes.key ?? model.get('key'),
      model,
      options,
    }),
  },
  'settings.edited': {
    event: SettingsEditedEvent,
    buildPayload: (model, options) => ({
      key: model.attributes.key ?? model.get('key'),
      model,
      options,
    }),
  },
  'post.published': {
    event: PostPublishedEvent,
    buildPayload: buildModelPayload,
  },
  'post.published.edited': {
    event: PostPublishedEditedEvent,
    buildPayload: buildModelPayload,
  },
  'post.unpublished': {
    event: PostUnpublishedEvent,
    buildPayload: buildModelPayload,
  },
  'page.published': {
    event: PagePublishedEvent,
    buildPayload: buildModelPayload,
  },
  'page.published.edited': {
    event: PagePublishedEditedEvent,
    buildPayload: buildModelPayload,
  },
  'page.unpublished': {
    event: PageUnpublishedEvent,
    buildPayload: buildModelPayload,
  },
  'post.scheduled': {
    event: PostScheduledEvent,
    buildPayload: buildModelPayload,
  },
  'post.unscheduled': {
    event: PostUnscheduledEvent,
    buildPayload: buildModelPayload,
  },
  'post.rescheduled': {
    event: PostRescheduledEvent,
    buildPayload: buildModelPayload,
  },
  'page.scheduled': {
    event: PageScheduledEvent,
    buildPayload: buildModelPayload,
  },
  'page.unscheduled': {
    event: PageUnscheduledEvent,
    buildPayload: buildModelPayload,
  },
  'page.rescheduled': {
    event: PageRescheduledEvent,
    buildPayload: buildModelPayload,
  },
  'post.added': {
    event: PostAddedEvent,
    buildPayload: buildModelPayload,
  },
  'post.deleted': {
    event: PostDeletedEvent,
    buildPayload: buildModelPayload,
  },
  'post.edited': {
    event: PostEditedEvent,
    buildPayload: buildModelPayload,
  },
  'page.added': {
    event: PageAddedEvent,
    buildPayload: buildModelPayload,
  },
  'page.deleted': {
    event: PageDeletedEvent,
    buildPayload: buildModelPayload,
  },
  'page.edited': {
    event: PageEditedEvent,
    buildPayload: buildModelPayload,
  },
  'post.tag.attached': {
    event: PostTagAttachedEvent,
    buildPayload: buildModelPayload,
  },
  'post.tag.detached': {
    event: PostTagDetachedEvent,
    buildPayload: buildModelPayload,
  },
  'page.tag.attached': {
    event: PageTagAttachedEvent,
    buildPayload: buildModelPayload,
  },
  'page.tag.detached': {
    event: PageTagDetachedEvent,
    buildPayload: buildModelPayload,
  },
  'member.added': {
    event: MemberAddedEvent,
    buildPayload: buildModelPayload,
  },
  'member.edited': {
    event: MemberEditedEvent,
    buildPayload: buildModelPayload,
  },
  'member.deleted': {
    event: MemberDeletedEvent,
    buildPayload: buildModelPayload,
  },
  'member.label.attached': {
    event: MemberLabelAttachedEvent,
    buildPayload: buildModelPayload,
  },
  'member.label.detached': {
    event: MemberLabelDetachedEvent,
    buildPayload: buildModelPayload,
  },
  'tag.added': {
    event: TagAddedEvent,
    buildPayload: buildModelPayload,
  },
  'tag.edited': {
    event: TagEditedEvent,
    buildPayload: buildModelPayload,
  },
  'tag.deleted': {
    event: TagDeletedEvent,
    buildPayload: buildModelPayload,
  },
  'tag.attached': {
    event: TagAttachedEvent,
    buildPayload: buildModelPayload,
  },
  'tag.detached': {
    event: TagDetachedEvent,
    buildPayload: buildModelPayload,
  },
  'user.added': {
    event: UserAddedEvent,
    buildPayload: buildModelPayload,
  },
  'user.edited': {
    event: UserEditedEvent,
    buildPayload: buildModelPayload,
  },
  'user.deleted': {
    event: UserDeletedEvent,
    buildPayload: buildModelPayload,
  },
  'user.activated': {
    event: UserActivatedEvent,
    buildPayload: buildModelPayload,
  },
  'user.activated.edited': {
    event: UserActivatedEditedEvent,
    buildPayload: buildModelPayload,
  },
  'user.deactivated': {
    event: UserDeactivatedEvent,
    buildPayload: buildModelPayload,
  },
  'user.attached': {
    event: UserAttachedEvent,
    buildPayload: buildModelPayload,
  },
  'user.detached': {
    event: UserDetachedEvent,
    buildPayload: buildModelPayload,
  },
  'label.added': {
    event: LabelAddedEvent,
    buildPayload: buildModelPayload,
  },
  'label.edited': {
    event: LabelEditedEvent,
    buildPayload: buildModelPayload,
  },
  'label.deleted': {
    event: LabelDeletedEvent,
    buildPayload: buildModelPayload,
  },
  'label.attached': {
    event: LabelAttachedEvent,
    buildPayload: buildModelPayload,
  },
  'label.detached': {
    event: LabelDetachedEvent,
    buildPayload: buildModelPayload,
  },
  'email.added': {
    event: EmailAddedEvent,
    buildPayload: buildModelPayload,
  },
  'email.edited': {
    event: EmailEditedEvent,
    buildPayload: buildModelPayload,
  },
  'email.deleted': {
    event: EmailDeletedEvent,
    buildPayload: buildModelPayload,
  },
  'webhook.added': {
    event: WebhookAddedEvent,
    buildPayload: buildModelPayload,
  },
  'webhook.edited': {
    event: WebhookEditedEvent,
    buildPayload: buildModelPayload,
  },
  'webhook.deleted': {
    event: WebhookDeletedEvent,
    buildPayload: buildModelPayload,
  },
  'integration.added': {
    event: IntegrationAddedEvent,
    buildPayload: buildModelPayload,
  },
  'comment.added': {
    event: CommentAddedEvent,
    buildPayload: buildModelPayload,
  },
  'comment_like.added': {
    event: CommentLikeAddedEvent,
    buildPayload: buildModelPayload,
  },
  'comment_report.added': {
    event: CommentReportAddedEvent,
    buildPayload: buildModelPayload,
  },
};

// Run tests or development with NUMERIC_IDS=1 to enable numeric object IDs
const forceNumericObjectIds = process.env.NODE_ENV !== 'production' && !!process.env.NUMERIC_IDS;
let numberGenerator = 0;

module.exports = function (Bookshelf) {
  Bookshelf.Model = Bookshelf.Model.extend(
    {
      initializeEvents: function () {
        // NOTE: triggered before `creating`/`updating`
        this.on('saving', function onSaving(newObj, attrs, options) {
          if (options.method === 'insert') {
            // id = 0 is still a valid value for external usage
            if (newObj.id === undefined || newObj.id === null) {
              newObj.setId();
            }
          }
        });

        this.on('fetched', this.onFetched);
        this.on('fetching', this.onFetching);
        this.on('fetched:collection', this.onFetchedCollection);
        this.on('fetching:collection', this.onFetchingCollection);
        this.on('creating', this.onCreating);
        this.on('created', this.onCreated);
        this.on('updating', this.onUpdating);
        this.on('updated', this.onUpdated);
        this.on('destroying', this.onDestroying);
        this.on('destroyed', this.onDestroyed);
        this.on('saving', this.onSaving);
        this.on('saved', this.onSaved);
      },

      /**
       * we auto generate a GUID for each resource
       * no auto increment
       */
      setId: function setId() {
        this.set('id', Bookshelf.Model.generateId());
      },

      /**
       * @NOTE
       * We have to remember the `_previousAttributes` attributes, because when destroying resources
       * We listen on the `onDestroyed` event and Bookshelf resets these properties right after the event.
       * If the query runs in a txn, `_previousAttributes` will be empty.
       */
      emitChange: function (model, event, options) {
        const _emit = (ghostEvent, _model, opts) => {
          if (!_model.wasChanged()) {
            return;
          }

          debug(_model.tableName, ghostEvent);

          if (!Object.hasOwn(MODEL_EVENTS, ghostEvent)) {
            throw new errors.IncorrectUsageError({
              message: `Unknown model event: ${ghostEvent}`,
            });
          }

          const { event: eventDef, buildPayload } = MODEL_EVENTS[ghostEvent];
          eventBus.getInstance().emit(eventDef, buildPayload(_model, opts));
        };

        if (!options.transacting) {
          return _emit(event, model, options);
        }

        if (!model.ghostEvents) {
          model.ghostEvents = [];

          // CASE: when importing, deleting or migrating content, lot's of model queries are happening in one transaction
          //       lot's of model events will be triggered. we ensure we set the max listeners to infinity.
          //       we are using `once` - we auto remove the listener afterwards
          if (options.importing || options.destroyAll || options.migrating) {
            options.transacting.setMaxListeners(0);
          }

          options.transacting.once('committed', (committed) => {
            if (!committed) {
              return;
            }

            _.each(this.ghostEvents, (obj) => {
              _emit(obj.event, model, obj.options);
            });

            delete model.ghostEvents;
          });
        }

        model.ghostEvents.push({
          event: event,
          options: {
            importing: options.importing,
            context: options.context,
          },
        });
      },

      /**
       * Do not call `toJSON`. This can remove properties e.g. password.
       * @returns {Promise<void>}
       */
      onValidate: async function onValidate(model, columns, options) {
        this.setEmptyValuesToNull();
        schema.validate(this.tableName, this, options);
      },

      onFetched() {},

      /**
       * http://knexjs.org/#Builder-forUpdate
       * https://dev.mysql.com/doc/refman/5.7/en/innodb-locking-reads.html
       *
       * Lock target collection/model for further update operations.
       * This avoids collisions and possible content override cases.
       *
       * Eager-loaded relations are not locked. They are often shared between
       * records (tags, authors, tiers), so locking them made concurrent edits
       * of different records deadlock. Locking the parent row already
       * serialises edits of the same record.
       */
      onFetching: function onFetching(model, columns, options) {
        if (options.forUpdate && options.transacting && !options.isEager) {
          options.query.forUpdate();
        }
      },

      onFetchedCollection() {},

      onFetchingCollection: function onFetchingCollection(model, columns, options) {
        if (options.forUpdate && options.transacting && !options.isEager) {
          options.query.forUpdate();
        }
      },

      onCreated(model, options) {
        return this.addAction(model, 'added', options);
      },

      /**
       * Adding resources implies setting these properties on the server side
       * - the bookshelf `timestamps` plugin sets `created_at` and `updated_at`
       *   - if plugin is disabled (e.g. import) we have a fallback condition
       *
       * Exceptions: internal context or importing
       */
      onCreating: function onCreating(model, attr, options) {
        if (Object.hasOwn(schema.tables[this.tableName], 'created_at')) {
          if (!model.get('created_at')) {
            model.set('created_at', new Date());
          }
        }

        if (Object.hasOwn(schema.tables[this.tableName], 'updated_at')) {
          if (!model.get('updated_at')) {
            model.set('updated_at', new Date());
          }
        }

        return Promise.resolve(this.onValidate(model, attr, options)).then(() => {
          /**
           * @NOTE:
           *
           * The API requires only specific attributes to send. If we don't set the rest explicitly to null,
           * we end up in a situation that on "created" events the field set is incomplete, which is super confusing
           * and hard to work with if you trigger internal events, which rely on full field set. This ensures consistency.
           *
           * @NOTE:
           *
           * Happens after validation to ensure we don't set fields which are not nullable on db level.
           */
          Object.keys(schema.tables[this.tableName])
            .filter((key) => key.indexOf('@@') === -1)
            .forEach((columnKey) => {
              if (model.get(columnKey) === undefined) {
                model.set(columnKey, null);
              }
            });

          model._changed = _.cloneDeep(model.changed);
        });
      },

      onUpdated(model, options) {
        return this.addAction(model, 'edited', options);
      },

      /**
       * Changing resources implies setting these properties on the server side
       * - ensure `created_at` never changes
       * - the bookshelf `timestamps` plugin sets `updated_at` automatically
       *
       * Exceptions:
       *   - importing data
       *   - internal context
       *   - if no context
       *
       * @deprecated: x_by fields (https://github.com/TryGhost/Ghost/issues/10286)
       */
      onUpdating: function onUpdating(model, attr, options) {
        if (this.relationships) {
          model.changed = _.omit(model.changed, this.relationships);
        }

        if (options && options.context && !options.context.internal && !options.importing) {
          if (Object.hasOwn(schema.tables[this.tableName], 'created_at')) {
            if (model.hasDateChanged('created_at', { beforeWrite: true })) {
              model.set('created_at', this.previous('created_at'));
            }
          }
        }

        // CASE: do not allow setting only the `updated_at` field, exception: importing
        if (Object.hasOwn(schema.tables[this.tableName], 'updated_at') && !options.importing) {
          if (options.migrating) {
            model.set('updated_at', model.previous('updated_at'));
          } else if (Object.keys(model.changed).length === 1 && model.changed.updated_at) {
            model.set('updated_at', model.previous('updated_at'));
            delete model.changed.updated_at;
          }
        }

        model._changed = _.cloneDeep(model.changed);

        return Promise.resolve(this.onValidate(model, attr, options));
      },

      onSaved() {},

      onSaving: function onSaving() {
        // Remove any properties which don't belong on the model
        this.attributes = this.pick(this.permittedAttributes());
      },

      onDestroying() {},

      onDestroyed(model, options) {
        if (!model._changed) {
          model._changed = {};
        }

        // @NOTE: Bookshelf destroys ".changed" right after this event, but we should not throw away the information
        //        It is useful for webhooks, events etc.
        // @NOTE: Bookshelf returns ".changed = {empty...}" on destroying (https://github.com/bookshelf/bookshelf/issues/1943)
        Object.assign(model._changed, _.cloneDeep(model.changed));

        return this.addAction(model, 'deleted', options);
      },
    },
    {
      generateId: function generateId() {
        if (forceNumericObjectIds) {
          numberGenerator = numberGenerator + 1;
          const counter = numberGenerator.toString();

          // 77777777 here are to make sure generated ids's are larger than naturally generated ones
          const base = '777777770000000000000000';
          const id = base.substring(0, base.length - counter.length) + counter;

          //// This always generates a valid object ID that is fully numeric
          return id;
        }
        return ObjectId().toHexString();
      },
    },
  );
};
