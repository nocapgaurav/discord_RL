"""Master database seeder - orchestrates all seeding operations.

Run with: uv run python scripts/seed.py
Options:
  --reset    Clear existing data before seeding
"""

import argparse
import os
import sys
from pathlib import Path

# Bulk seed data is FK-valid but inserted in flush order, not dependency order,
# so SQLite foreign-key enforcement (enabled per-connection in app/db/session.py)
# would reject forward references. Disable enforcement for the seeding process
# only — the API server keeps it ON so server deletes cascade correctly.
os.environ["RL_DISABLE_FK_ENFORCEMENT"] = "1"

# Add backend to Python path
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.db.session import SessionLocal


def clear_database(db):
    """Clear all data from seed-tracked tables. Skips tables that do not exist (e.g. migrations not run)."""
    from sqlalchemy.exc import OperationalError

    from app.models import DummyRlEnvMockTable

    print("⚠️  Clearing existing data...")

    tables_to_clear = [DummyRlEnvMockTable]
    for model in tables_to_clear:
        try:
            db.query(model).delete()
        except OperationalError as e:
            if "no such table" in str(e).lower():
                print(f"    ⚠ Skipping {model.__tablename__} (table does not exist; run migrations first)")
            else:
                raise

    db.commit()
    print("    ✓ Database cleared")


def _backfill_channel_last_message_ids(db) -> None:
    """Set each channel's denormalised ``last_message_id`` to its newest message.

    The runtime maintains this pointer on message-send, but the seeders insert
    messages directly without updating it. Unread computation, DM-sidebar
    recency ordering, and the Quick Switcher all read ``channels.last_message_id``
    — so backfill it once after all rows are seeded.
    """
    from sqlalchemy import func, select, update

    from app.models.channels import Channel
    from app.models.messages import Message

    maxes = dict(
        db.execute(
            select(Message.channel_id, func.max(Message.message_id))
            .where(Message.deleted_at.is_(None))
            .group_by(Message.channel_id)
        ).all()
    )
    for channel_id, last_id in maxes.items():
        db.execute(
            update(Channel)
            .where(Channel.channel_id == channel_id)
            .values(last_message_id=last_id)
        )
    print(f"  ↳ backfilled last_message_id for {len(maxes)} channels")


def seed_all(reset: bool = False):
    """Run all seeders in correct dependency order."""
    
    db = SessionLocal()
    
    try:
        print("=" * 70)
        print("🌱 DATABASE SEEDING STARTED")
        print("=" * 70)
        
        if reset:
            clear_database(db)
            print()

        from scripts.seeds.seed_discord_unveiled import seed_discord_unveiled
        from scripts.seeds.seed_friends_demo import seed_friends_demo
        from scripts.seeds.seed_invites_demo import seed_invites_demo

        # Real Discord-Unveiled servers replace the hand-crafted demo world.
        # seed_friends_demo still runs to populate the Friends page (its users
        # 10–30 / DM channels 100–105 are independent of the demo servers).
        seed_discord_unveiled(db)
        seed_friends_demo(db)
        # Depends on the friend-DM channels (100–105) created by the friends seed.
        seed_invites_demo(db)

        _backfill_channel_last_message_ids(db)

        db.commit()
        print("\n✅ Seeding committed to database")
        
        # FINAL SUMMARY
        print("\n" + "=" * 70)
        print("🎉 DATABASE SEEDING COMPLETED SUCCESSFULLY!")
        print("=" * 70)
        print("\n🚀 Your database is ready for development!")
        print("=" * 70)
        
    except Exception as e:
        print(f"\n❌ ERROR during seeding: {e}")
        import traceback
        traceback.print_exc()
        db.rollback()
        raise
    finally:
        db.close()


def main():
    """Main entry point with argument parsing."""
    parser = argparse.ArgumentParser(
        description="Seed the database with sample data",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  uv run python scripts/seed.py              # Seed with sample data
  uv run python scripts/seed.py --reset      # Clear data first, then seed
        """
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Clear existing data before seeding"
    )
    
    args = parser.parse_args()
    
    seed_all(reset=args.reset)


if __name__ == "__main__":
    main()

