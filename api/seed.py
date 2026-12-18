from main import *


def seed(password):
    if not demo or len(password) < 10:
        raise RuntimeError("Set DEMO=1 and DEMO_PASSWORD (10+ characters)")
    with engine.begin() as c:
        for i, name in enumerate(
            [
                "State Highways",
                "Municipal Corporation",
                "Traffic Management",
                "National Highways",
                "Rural Roads",
            ],
            1,
        ):
            if not c.scalar(select(departments.c.id).where(departments.c.id == i)):
                add(c, departments, id=i, name=name)
        for i, name in enumerate(["Coimbatore", "Tiruppur"], 1):
            if not c.scalar(select(districts.c.id).where(districts.c.id == i)):
                add(c, districts, id=i, name=name)
        for email, role in [("rider@road.test", 1), ("officer@road.test", 2)]:
            if not c.scalar(select(users.c.id).where(users.c.email == email)):
                uid = add(c, users, email=email, password=ph.hash(password), role=role)
                if role == 2:
                    add(c, profiles, uid=uid, dept=1, district=1)


if __name__ == "__main__":
    seed(os.getenv("DEMO_PASSWORD", ""))
