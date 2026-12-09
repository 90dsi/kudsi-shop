"""Marketplace backend tests (stdlib unittest).

Run from the project root:

    python -m unittest tests.test_marketplace -v

Uses a throwaway data directory, so it never touches the real shop database.
"""

import os
import sys
import tempfile
import unittest
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ["NEXUSKEYS_DATA_DIR"] = tempfile.mkdtemp(prefix="kudsi-market-test-")
os.environ["COOKIE_SECURE"] = "0"
os.environ["SECRET_KEY"] = "marketplace-test-secret"

import app as appmod  # noqa: E402
import wallet  # noqa: E402
from db import fetch_one, money_db  # noqa: E402

CSRF = "test-csrf-token"
PASSWORD = "password123"


def tag():
    return uuid.uuid4().hex[:10]


class MarketplaceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        appmod.app.testing = True
        cls.admin = cls.client()
        response = cls.admin.post(
            "/api/setup",
            json={"email": "admin@example.com", "password": PASSWORD, "name": "Admin"},
        )
        assert response.status_code == 200, response.get_data(as_text=True)

    @staticmethod
    def client():
        client = appmod.app.test_client()
        client.set_cookie("kudsi_csrf", CSRF)
        return client

    # ------------------------------------------------------------- helpers
    def signup(self, name="Customer"):
        client = self.client()
        # Tests legitimately create many accounts; bypass the per-IP login throttle
        # that exists for production abuse protection.
        appmod._attempts.clear()
        email = f"{tag()}@example.com"
        response = client.post(
            "/api/auth/signup",
            json={"name": name, "email": email, "password": PASSWORD},
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        return client, response.get_json()["user"]

    def post(self, client, path, payload=None):
        return client.post(path, json=payload or {}, headers={"X-CSRF-Token": CSRF})

    def patch(self, client, path, payload=None):
        return client.patch(path, json=payload or {}, headers={"X-CSRF-Token": CSRF})

    def category(self):
        row = fetch_one("SELECT name FROM categories ORDER BY sort_order, name LIMIT 1")
        self.assertIsNotNone(row, "the seeded database should contain categories")
        return row["name"]

    def configure(self, global_percent=10, release_days=3):
        response = self.post(
            self.admin,
            "/api/admin/market/settings",
            {
                "globalPercent": global_percent,
                "promoPercent": "",
                "minCommission": "",
                "maxCommission": "",
                "releaseDays": release_days,
                "payoutMin": 5,
            },
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))

    def topup(self, user_id, cents):
        with money_db() as con:
            wallet.record(
                con,
                user_id,
                "topup",
                "credit",
                cents,
                reference=f"test-topup-{tag()}",
                note="Test funding",
            )

    def balance(self, user_id):
        return int(fetch_one("SELECT balance_cents FROM users WHERE id = ?", (user_id,))["balance_cents"])

    def apply_seller(self, client):
        response = self.post(
            client,
            "/api/seller-application",
            {
                "discord": "seller#0001",
                "telegram": "@seller",
                "sellIntent": "Digital game accounts and software licenses",
                "businessDescription": "I sell verified digital accounts with full warranty and fast delivery.",
                "experience": "Three years selling on marketplace communities.",
                "portfolio": "https://example.com/portfolio",
            },
        )
        self.assertEqual(response.status_code, 201, response.get_data(as_text=True))
        return response.get_json()["application"]

    def approve_application(self, application_id):
        response = self.post(
            self.admin,
            f"/api/admin/market/applications/{application_id}/decide",
            {"action": "approve", "note": "Approved by test suite."},
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        return response.get_json()["application"]

    def create_seller(self, name="Seller"):
        client, user = self.signup(name)
        application = self.apply_seller(client)
        self.approve_application(application["id"])
        return client, user, application

    def create_product(self, client, price_cents=10000, stock=5, **overrides):
        payload = {
            "name": f"Test listing {tag()}",
            "description": "A detailed marketplace test listing with enough description text.",
            "category": self.category(),
            "priceCents": price_cents,
            "stock": stock,
            "deliveryType": "manual",
            "deliveryInstructions": "Send the buyer their credentials after payment.",
            "extraInfo": "Instant support included.",
            "productType": "account",
        }
        payload.update(overrides)
        response = self.post(client, "/api/seller/products", payload)
        self.assertEqual(response.status_code, 201, response.get_data(as_text=True))
        return response.get_json()["product"]

    def approve_product(self, product_id):
        response = self.patch(
            self.admin, f"/api/admin/market/products/{product_id}", {"action": "approve"}
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        return response.get_json()["product"]

    def buy(self, client, product_id, qty=1, key=None):
        response = self.post(
            client,
            "/api/market/orders",
            {"productId": product_id, "qty": qty, "idempotencyKey": key or f"buy-{tag()}"},
        )
        self.assertEqual(response.status_code, 201, response.get_data(as_text=True))
        return response.get_json()["order"]

    def deliver(self, seller_client, order_id):
        response = self.post(
            seller_client,
            f"/api/seller/orders/{order_id}/deliver",
            {"notes": "Delivered via dashboard.", "content": "username / password"},
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        return response.get_json()["order"]

    def seller_totals(self, seller_client):
        response = seller_client.get("/api/seller/earnings")
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        return response.get_json()["totals"]

    # --------------------------------------------------------------- tests
    def test_unapproved_customer_cannot_use_seller_or_admin_endpoints(self):
        client, user = self.signup("Not a seller")

        self.assertEqual(client.get("/api/seller/overview").status_code, 403)
        self.assertEqual(client.get("/api/seller/products").status_code, 403)
        self.assertEqual(
            self.post(client, "/api/seller/products", {"name": "Nope" * 5}).status_code, 403
        )
        self.assertEqual(client.get("/api/admin/market/overview").status_code, 403)

        # Role must stay "customer"; seller access is granted by seller_profiles only.
        me = client.get("/api/auth/me").get_json()["user"]
        self.assertEqual(me["role"], "customer")

    def test_application_approval_creates_profile_and_rejection_leaves_role(self):
        client, user = self.signup("Applicant")
        application = self.apply_seller(client)

        pending = client.get("/api/seller-application").get_json()
        self.assertEqual(pending["application"]["status"], "pending")
        self.assertFalse(pending["seller"])

        self.approve_application(application["id"])
        profile = fetch_one("SELECT * FROM seller_profiles WHERE user_id = ?", (user["id"],))
        self.assertIsNotNone(profile)
        self.assertEqual(profile["status"], "active")
        self.assertEqual(client.get("/api/seller/overview").status_code, 200)
        self.assertEqual(client.get("/api/auth/me").get_json()["user"]["role"], "customer")

        # A rejected applicant is never given a seller profile.
        rejected_client, rejected_user = self.signup("Rejected")
        rejected_app = self.apply_seller(rejected_client)
        response = self.post(
            self.admin,
            f"/api/admin/market/applications/{rejected_app['id']}/decide",
            {"action": "reject", "note": "Incomplete portfolio."},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(fetch_one("SELECT * FROM seller_profiles WHERE user_id = ?", (rejected_user["id"],)))
        self.assertEqual(rejected_client.get("/api/seller/overview").status_code, 403)

    def test_suspend_and_reactivate_revoke_seller_access(self):
        seller_client, user, _ = self.create_seller()
        product = self.create_product(seller_client)
        self.approve_product(product["id"])

        response = self.patch(
            self.admin,
            f"/api/admin/market/sellers/{user['id']}",
            {"action": "suspend", "reason": "Test suspension"},
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertEqual(seller_client.get("/api/seller/products").status_code, 403)

        hidden = self.client().get("/api/market/products?q=" + product["name"])
        listed = [p["id"] for p in hidden.get_json()["products"]]
        self.assertNotIn(product["id"], listed)

        response = self.patch(
            self.admin,
            f"/api/admin/market/sellers/{user['id']}",
            {"action": "reactivate", "reason": "Test reactivation"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(seller_client.get("/api/seller/products").status_code, 200)

    def test_commission_is_snapshotted_per_order(self):
        self.configure(global_percent=10, release_days=3)
        seller_client, seller, _ = self.create_seller()
        product = self.create_product(seller_client, price_cents=10000)
        self.approve_product(product["id"])

        buyer_client, buyer = self.signup("Buyer")
        self.topup(buyer["id"], 20000)
        order = self.buy(buyer_client, product["id"])

        self.assertEqual(order["commissionCents"], 1000)
        self.assertEqual(order["commissionBps"], 1000)
        self.assertEqual(order["sellerNetCents"], 9000)

        # Changing the global rate later must not rewrite the completed sale.
        self.configure(global_percent=25, release_days=3)
        detail = self.admin.get(f"/api/admin/market/orders/{order['id']}").get_json()["order"]
        self.assertEqual(detail["commissionCents"], 1000)
        self.assertEqual(detail["commissionBps"], 1000)
        self.assertEqual(detail["sellerNetCents"], 9000)

        # And the next sale uses the new rate.
        buyer2_client, buyer2 = self.signup("Buyer two")
        self.topup(buyer2["id"], 20000)
        order2 = self.buy(buyer2_client, product["id"])
        self.assertEqual(order2["commissionCents"], 2500)
        self.assertEqual(order2["sellerNetCents"], 7500)

    def test_purchase_is_idempotent_and_prevents_overselling(self):
        self.configure(global_percent=10, release_days=3)
        seller_client, seller, _ = self.create_seller()
        product = self.create_product(seller_client, price_cents=5000, stock=1)
        self.approve_product(product["id"])

        buyer_client, buyer = self.signup("Buyer one")
        self.topup(buyer["id"], 5000)
        key = f"idem-{tag()}"
        first = self.buy(buyer_client, product["id"], key=key)
        second = self.buy(buyer_client, product["id"], key=key)

        self.assertEqual(first["id"], second["id"])
        self.assertEqual(self.balance(buyer["id"]), 0)
        self.assertEqual(fetch_one("SELECT stock FROM products WHERE id = ?", (product["id"],))["stock"], 0)

        buyer2_client, buyer2 = self.signup("Buyer two")
        self.topup(buyer2["id"], 5000)
        response = self.post(
            buyer2_client, "/api/market/orders", {"productId": product["id"], "qty": 1}
        )
        self.assertEqual(response.status_code, 400, response.get_data(as_text=True))
        self.assertEqual(self.balance(buyer2["id"]), 5000)

    def test_escrow_release_controls_available_earnings_and_withdrawals(self):
        self.configure(global_percent=10, release_days=3)
        seller_client, seller, _ = self.create_seller()
        product = self.create_product(seller_client, price_cents=10000)
        self.approve_product(product["id"])

        buyer_client, buyer = self.signup("Buyer")
        self.topup(buyer["id"], 10000)
        order = self.buy(buyer_client, product["id"])
        self.assertEqual(self.balance(buyer["id"]), 0)

        delivered = self.deliver(seller_client, order["id"])
        self.assertEqual(delivered["status"], "buyer_confirmation")

        confirm = self.post(buyer_client, f"/api/market/orders/{order['id']}/confirm")
        self.assertEqual(confirm.status_code, 200, confirm.get_data(as_text=True))

        totals = self.seller_totals(seller_client)
        self.assertEqual(totals["pendingCents"], 9000)
        self.assertEqual(totals["availableCents"], 0)

        # Pending escrow cannot be withdrawn.
        blocked = self.post(
            seller_client,
            "/api/seller/withdrawals",
            {"amount": 50, "method": "paypal", "details": "seller@example.com"},
        )
        self.assertEqual(blocked.status_code, 400, blocked.get_data(as_text=True))

        release = self.post(
            self.admin, f"/api/admin/market/orders/{order['id']}/release", {"note": "Test release"}
        )
        self.assertEqual(release.status_code, 200, release.get_data(as_text=True))

        totals = self.seller_totals(seller_client)
        self.assertEqual(totals["pendingCents"], 0)
        self.assertEqual(totals["availableCents"], 9000)

        payout = self.post(
            seller_client,
            "/api/seller/withdrawals",
            {"amount": 50, "method": "paypal", "details": "seller@example.com"},
        )
        self.assertEqual(payout.status_code, 201, payout.get_data(as_text=True))
        withdrawal = payout.get_json()["withdrawal"]
        self.assertEqual(withdrawal["amountCents"], 5000)
        self.assertEqual(withdrawal["status"], "pending")
        self.assertEqual(self.seller_totals(seller_client)["availableCents"], 4000)

        # The seller payout never touches the seller's customer wallet balance.
        self.assertEqual(self.balance(seller["id"]), 0)

        approve = self.patch(
            self.admin,
            f"/api/admin/withdrawals/{withdrawal['id']}",
            {"status": "completed", "adminNote": "Paid by test"},
        )
        self.assertEqual(approve.status_code, 200, approve.get_data(as_text=True))
        self.assertEqual(self.seller_totals(seller_client)["withdrawnCents"], 5000)
        self.assertEqual(self.balance(seller["id"]), 0)

        # Rejecting a payout returns the reserved amount to available earnings.
        second = self.post(
            seller_client,
            "/api/seller/withdrawals",
            {"amount": 10, "method": "paypal", "details": "seller@example.com"},
        )
        self.assertEqual(second.status_code, 201)
        second_id = second.get_json()["withdrawal"]["id"]
        self.assertEqual(self.seller_totals(seller_client)["availableCents"], 3000)
        rejected = self.patch(
            self.admin,
            f"/api/admin/withdrawals/{second_id}",
            {"status": "rejected", "adminNote": "Test rejection"},
        )
        self.assertEqual(rejected.status_code, 200)
        self.assertEqual(self.seller_totals(seller_client)["availableCents"], 4000)

    def test_refund_restores_buyer_and_takes_back_seller_earnings(self):
        self.configure(global_percent=10, release_days=3)
        seller_client, seller, _ = self.create_seller()
        product = self.create_product(seller_client, price_cents=10000)
        self.approve_product(product["id"])

        buyer_client, buyer = self.signup("Buyer")
        self.topup(buyer["id"], 10000)
        order = self.buy(buyer_client, product["id"])
        self.assertEqual(self.balance(buyer["id"]), 0)
        self.assertEqual(self.seller_totals(seller_client)["pendingCents"], 9000)

        refund = self.post(
            self.admin, f"/api/admin/market/orders/{order['id']}/refund", {"note": "Test refund"}
        )
        self.assertEqual(refund.status_code, 200, refund.get_data(as_text=True))
        self.assertEqual(self.balance(buyer["id"]), 10000)
        self.assertEqual(self.seller_totals(seller_client)["pendingCents"], 0)

        detail = self.admin.get(f"/api/admin/market/orders/{order['id']}").get_json()["order"]
        self.assertEqual(detail["status"], "refunded")

        # A second refund must not credit the buyer again.
        again = self.post(
            self.admin, f"/api/admin/market/orders/{order['id']}/refund", {"note": "Again"}
        )
        self.assertEqual(again.status_code, 400)
        self.assertEqual(self.balance(buyer["id"]), 10000)

    def test_dispute_blocks_automatic_release_until_resolved(self):
        self.configure(global_percent=10, release_days=0)
        seller_client, seller, _ = self.create_seller()
        product = self.create_product(seller_client, price_cents=10000)
        self.approve_product(product["id"])

        buyer_client, buyer = self.signup("Buyer")
        self.topup(buyer["id"], 10000)
        order = self.buy(buyer_client, product["id"])
        self.deliver(seller_client, order["id"])

        dispute = self.post(
            buyer_client,
            f"/api/market/orders/{order['id']}/dispute",
            {
                "reason": "Item not as described",
                "description": "The delivered credentials do not match the listing description.",
            },
        )
        self.assertEqual(dispute.status_code, 201, dispute.get_data(as_text=True))
        dispute_id = dispute.get_json()["dispute"]["id"]

        blocked = self.post(
            self.admin, f"/api/admin/market/orders/{order['id']}/release", {"note": "Try release"}
        )
        self.assertEqual(blocked.status_code, 400, blocked.get_data(as_text=True))
        self.assertEqual(self.seller_totals(seller_client)["availableCents"], 0)

        resolved = self.post(
            self.admin,
            f"/api/admin/market/disputes/{dispute_id}/resolve",
            {"action": "refund", "note": "Refunded after review."},
        )
        self.assertEqual(resolved.status_code, 200, resolved.get_data(as_text=True))
        self.assertEqual(resolved.get_json()["dispute"]["status"], "resolved_refunded")
        self.assertEqual(self.balance(buyer["id"]), 10000)
        self.assertEqual(self.seller_totals(seller_client)["pendingCents"], 0)

        detail = self.admin.get(f"/api/admin/market/orders/{order['id']}").get_json()["order"]
        self.assertEqual(detail["status"], "refunded")

    def test_reviews_require_a_completed_order_and_are_unique(self):
        self.configure(global_percent=10, release_days=3)
        seller_client, seller, _ = self.create_seller()
        product = self.create_product(seller_client, price_cents=5000)
        self.approve_product(product["id"])

        buyer_client, buyer = self.signup("Buyer")
        self.topup(buyer["id"], 5000)
        order = self.buy(buyer_client, product["id"])

        early = self.post(
            buyer_client, f"/api/market/orders/{order['id']}/review", {"rating": 5}
        )
        self.assertEqual(early.status_code, 400, early.get_data(as_text=True))

        self.deliver(seller_client, order["id"])
        self.post(buyer_client, f"/api/market/orders/{order['id']}/confirm")

        review = self.post(
            buyer_client,
            f"/api/market/orders/{order['id']}/review",
            {"rating": 5, "body": "Excellent seller, fast delivery."},
        )
        self.assertEqual(review.status_code, 201, review.get_data(as_text=True))
        self.assertEqual(review.get_json()["review"]["rating"], 5)

        duplicate = self.post(
            buyer_client, f"/api/market/orders/{order['id']}/review", {"rating": 1}
        )
        self.assertEqual(duplicate.status_code, 400)

        # Admin moderation hides the review from public seller ratings.
        review_id = review.get_json()["review"]["id"]
        hidden = self.patch(
            self.admin, f"/api/admin/market/reviews/{review_id}", {"action": "hide"}
        )
        self.assertEqual(hidden.status_code, 200, hidden.get_data(as_text=True))
        self.assertEqual(hidden.get_json()["review"]["status"], "hidden")

    def test_admin_market_pages_and_overview_load(self):
        self.configure()
        overview = self.admin.get("/api/admin/market/overview")
        self.assertEqual(overview.status_code, 200, overview.get_data(as_text=True))
        self.assertIn("financial", overview.get_json()["overview"])

        for path in (
            "/api/admin/market/applications",
            "/api/admin/market/sellers",
            "/api/admin/market/products",
            "/api/admin/market/orders",
            "/api/admin/market/disputes",
            "/api/admin/market/settings",
            "/api/admin/market/reviews",
            "/api/admin/market/transactions",
        ):
            response = self.admin.get(path)
            self.assertEqual(response.status_code, 200, f"{path}: {response.get_data(as_text=True)}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
