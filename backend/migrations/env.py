from alembic import context

from invoice_app.database import Base, database_engine
from invoice_app.settings import Settings

settings = Settings.from_env()
engine = database_engine(settings.database_url)

try:
    if context.is_offline_mode():
        context.configure(
            dialect_name=engine.dialect.name, target_metadata=Base.metadata
        )
        with context.begin_transaction():
            context.run_migrations()
    else:
        with engine.connect() as connection:
            context.configure(connection=connection, target_metadata=Base.metadata)
            with context.begin_transaction():
                context.run_migrations()
finally:
    engine.dispose()
