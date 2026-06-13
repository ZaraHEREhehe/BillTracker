"""
Single place that writes audit_log rows. Every state-changing service calls
this inside the same DB transaction as the change itself.
"""
# TODO: implement write_audit(db, actor, action, entity, before, after)
