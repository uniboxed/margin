# The window of Margin's download, as dmgbuild reads it (scripts/disk-image.sh). Its picture, and why things stand where
# they do: scripts/disk-picture.ts.
here = defines["here"]  # noqa: F821 (dmgbuild's own)
format = "ULFO"
filesystem = "HFS+"
files = [defines["app"]]  # noqa: F821
symlinks = {"Applications": "/Applications"}
icon = here + "/volume.icns"
background = here + "/picture.png"  # (and picture@2x.png beside it)

default_view = "icon-view"
arrange_by = None
icon_size = 128
text_size = 13
label_pos = "bottom"
show_icon_preview = False
show_status_bar = show_tab_view = show_toolbar = show_pathbar = show_sidebar = False
# From the screen's bottom left. The picture's 440 and a title bar's 28: a bar that's taller covers a little of the
# picture's foot, and none leaves a stripe under it.
window_rect = ((320, 260), (720, 468))
icon_locations = {"Margin.app": (116, 160), "Applications": (468, 200)}
# (For somebody whose Finder shows hidden files: below the window, not over the picture.)
icon_locations.update({name: (116 + 160 * i, 900) for i, name in enumerate([".background.tiff", ".DS_Store", ".VolumeIcon.icns", ".fseventsd", ".Trashes"])})
