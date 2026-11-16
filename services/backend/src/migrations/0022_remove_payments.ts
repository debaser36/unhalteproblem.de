import { Effect } from "effect";
import { SqlClient } from "effect/sql";

/**
 * Removes payments (0020), feature credits (0021) and the role
 * `mealPlanBuyer`: the site no longer takes money, so there are no
 * payments, subscriptions, tips or bought meal-plan credits anymore.
 *
 * Payments never went live: only Stripe's test mode was ever used, so the
 * rows dropped here are test data without a retention obligation, and
 * Stripe keeps its own records anyway. Like every migration this can't be
 * undone; the way back is a backup (docs/database.md).
 *
 * In this order, so that every statement finds the state it needs:
 *
 * 1. Roles held only because of a payment or a credit (user_roles.manual =
 *    false) are revoked the way the payment code revoked them when an
 *    entitlement ended: a `revoked` entry in user_role_changes without an
 *    actor, and no audit_log entry. Roles someone granted (manual = true)
 *    stay, including a foodPlanner a superAdmin granted to someone who had
 *    also paid for it.
 * 2. `mealPlanBuyer` goes completely: its rows in user_roles, whoever
 *    granted them, and its whole history in user_role_changes, since the
 *    role checks no longer accept it. Step 1 leaves it out of the
 *    revocations for the same reason.
 * 3. user_roles.manual is dropped: every role left was granted by someone.
 * 4. The payment and credit tables are dropped.
 * 5. The audit entries of the five payment actions are deleted, and
 *    audit_log_action_check goes back to the list of 0018.
 * 6. Outbox messages of the payment topics are deleted.
 *
 * user_roles_role_check, user_role_changes_role_check (0021) and
 * audit_log_action_check (0021) are replaced under the same names, the same
 * way 0012 and 0015 did; see there for why each is one statement and
 * validated right away. Unlike there, the new checks narrow the old ones:
 * the rows they would reject are deleted first, in the same transaction, so
 * re-adding them can't fail. The blogEditor pattern is unchanged.
 *
 * meal_plans.started_at (0021) stays: the meal planner still marks with it
 * that a plan's job started. Apart from it, user_roles.manual and the
 * checks, 0020 and 0021 changed nothing outside their own tables (no index
 * on meal_plans or any other existing table), so nothing else is left.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // 1. As the payment code logged an ended entitlement: no actor, the time
  // of the change (here the migration's, truncated to milliseconds like the
  // timestamps the application writes, as in 0018). Ordered, so the log's
  // ids follow user and role.
  yield* sql`
    INSERT INTO user_role_changes (user_id, role, change, changed_by, changed_at)
    SELECT user_id, role, 'revoked', NULL, date_trunc('milliseconds', now())
    FROM user_roles
    WHERE NOT manual AND role <> 'mealPlanBuyer'
    ORDER BY user_id, role
  `;
  yield* sql`DELETE FROM user_roles WHERE NOT manual`;

  // 2. Remaining mealPlanBuyer rows could only have been granted by hand.
  yield* sql`DELETE FROM user_roles WHERE role = 'mealPlanBuyer'`;
  yield* sql`DELETE FROM user_role_changes WHERE role = 'mealPlanBuyer'`;
  yield* sql`
    ALTER TABLE user_roles
      DROP CONSTRAINT user_roles_role_check,
      ADD CONSTRAINT user_roles_role_check
        CHECK (
          role IN ('normalUser', 'admin', 'superAdmin', 'foodPlanner')
          OR (
            role ~ '^blogEditor:[a-z0-9]+(-[a-z0-9]+)*$'
            AND char_length(role) <= 75
          )
        )
  `;
  yield* sql`
    ALTER TABLE user_role_changes
      DROP CONSTRAINT user_role_changes_role_check,
      ADD CONSTRAINT user_role_changes_role_check
        CHECK (
          role IN ('normalUser', 'admin', 'superAdmin', 'foodPlanner')
          OR (
            role ~ '^blogEditor:[a-z0-9]+(-[a-z0-9]+)*$'
            AND char_length(role) <= 75
          )
        )
  `;

  // 3.
  yield* sql`ALTER TABLE user_roles DROP COLUMN manual`;

  // 4. Without CASCADE, each table after the ones referring to it, so that a
  // dependency nobody expected fails the migration instead of silently
  // going with the table. Indexes and constraints go with their tables.
  //
  // feature_credits refers to payments; payment_product_credits,
  // payment_product_roles and payment_prices to payment_products. payments,
  // payment_subscriptions and stripe_customers refer only to users, and
  // stripe_events to nothing.
  yield* sql`DROP TABLE feature_credits`;
  yield* sql`DROP TABLE payment_product_credits`;
  yield* sql`DROP TABLE payment_product_roles`;
  yield* sql`DROP TABLE payments`;
  yield* sql`DROP TABLE payment_subscriptions`;
  yield* sql`DROP TABLE payment_prices`;
  yield* sql`DROP TABLE payment_products`;
  yield* sql`DROP TABLE stripe_customers`;
  yield* sql`DROP TABLE stripe_events`;

  // 5. The actions 0020 and 0021 added.
  yield* sql`
    DELETE FROM audit_log
    WHERE action IN (
      'payment_refunded',
      'payment_product_updated',
      'payment_product_roles_changed',
      'payment_product_credits_changed',
      'payment_catalog_synced'
    )
  `;
  yield* sql`
    ALTER TABLE audit_log
      DROP CONSTRAINT audit_log_action_check,
      ADD CONSTRAINT audit_log_action_check
        CHECK (
          action IN (
            'login',
            'logout',
            'login_refused',
            'role_granted',
            'role_revoked',
            'user_restricted',
            'restriction_lifted',
            'account_deleted',
            'outbox_retried',
            'contact_message_deleted',
            'blog_created',
            'blog_updated',
            'post_deleted',
            'project_created',
            'project_updated',
            'project_deleted',
            'blog_request_approved',
            'blog_request_rejected',
            'category_created',
            'category_renamed',
            'category_merged',
            'category_deleted'
          )
        )
  `;

  // 6. Pending and dead alike: nothing handles these topics anymore, and the
  // outbox claims per topic, so they would stay forever (and a dead one
  // could still be retried from the admin insights, to no effect).
  yield* sql`
    DELETE FROM outbox
    WHERE topic IN ('payments.stripe-event', 'payments.cancel-subscriptions')
  `;
});
