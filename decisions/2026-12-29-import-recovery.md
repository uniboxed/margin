# The library can roll back an interrupted import (`feat/import-core`, 2026-12-29)

An import has one record and several files. Saving each file whole still let a stop in the middle leave the record
without the pins. Trying again then treated the missing pins as things the person had removed.

- Before changing any file in a library save that includes the import records, the writer keeps links to the old
  files and their backups, or notes that a file was absent. Where a link is impossible it keeps a copy.
- The writer renames this folder into place before the first change and away after the last. If Margin stops with
  the folder there, the library restores the old files before reading anything. A second stop during recovery leaves
  only the work still to do. If recovery fails, the library stays closed to writes.
- Ordinary edits keep their usual cost. A save that can't keep the file it would replace stops before replacing it.

The test stops the writer after each file, opens the library again, retries the import and takes it out.
