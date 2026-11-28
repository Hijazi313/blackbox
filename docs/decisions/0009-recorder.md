# 0009: Local recorder files
Date: 2026-11-28
Question: How should v1 write and read local run events?
Options:
- One JSONL file per run with an in-process queue: easy to inspect and recover line by line; concurrent processes are not coordinated.
- A shared file or database with concurrent writers: offers other grouping or coordination options but adds complexity beyond v1.
Choice: The caller supplies the directory and run ID; write one file per run, create the run file exclusively, serialize each recorder's appends, and report corrupt or unterminated lines individually. A recorder accepts only its own safe run ID. Bodies are not redacted here. Use the existing workspace core package and Node file APIs; no external dependency is needed. Duplicating the schema or adding a file-writing library would add maintenance without a v1 benefit.
Why: A queue orders writes and lets close wait for accepted appends. O_APPEND alone does not provide that lifecycle guarantee or coordinate multiple writes within a process. It does not coordinate separate recorder instances or processes; callers must ensure one writer per run.
Durability: Close the file handle after the queue drains, but do not call fsync. A successful append is not a guarantee of survival after power loss. Forced synchronization per event would add latency; change this if measured durability requirements justify it.
Permissions: Create only the supplied output directory itself, if absent, with mode 0700; its parent directories must already exist. A missing parent returns an I/O error. Create new run files with mode 0600, subject to the operating system and umask. Existing permissions are not changed; the caller must provide a private existing directory. Change this if an explicit permission-management policy is adopted. Missing parents are errors.
Size: No maximum size or rotation; large runs consume disk space and reading loads the whole file. Add bounds, rotation, or a database when measured run sizes or operational needs justify them.
What would change it: Cross-process writers or multi-process runs require coordination and potentially another store; stronger crash guarantees require a durability policy; shared access requires a permissions policy; large recordings require bounded storage and reading.
Status: accepted
