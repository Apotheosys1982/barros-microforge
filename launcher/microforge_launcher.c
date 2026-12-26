#include <fcntl.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static int resolve_bundle_root(char *bundle_root, size_t bundle_root_size) {
  char executable_path[PATH_MAX];
  uint32_t executable_path_size = sizeof(executable_path);
  if (_NSGetExecutablePath(executable_path, &executable_path_size) != 0) {
    return 0;
  }

  char resolved_path[PATH_MAX];
  if (realpath(executable_path, resolved_path) == NULL) {
    return 0;
  }

  char *cursor = resolved_path;
  for (int i = 0; i < 3; i++) {
    char *slash = strrchr(cursor, '/');
    if (slash == NULL) {
      return 0;
    }
    *slash = '\0';
  }

  if (strlen(cursor) + 1 > bundle_root_size) {
    return 0;
  }
  strcpy(bundle_root, cursor);
  return 1;
}

int main(void) {
  const char *home = getenv("HOME");
  char project_root[PATH_MAX];
  if (!home || *home != '/' || snprintf(project_root, sizeof(project_root), "%s/Library/Application Support/MicroForge/project", home) >= (int)sizeof(project_root)) return 1;
  char bundle_root[PATH_MAX];
  char app_executable[PATH_MAX];
  char app_html[PATH_MAX];
  char app_gui_root[PATH_MAX];

  if (!resolve_bundle_root(bundle_root, sizeof(bundle_root))) {
    fprintf(stderr, "MicroForge Launcher could not resolve its app bundle path.\n");
    return 1;
  }

  snprintf(app_executable, sizeof(app_executable), "%s/Contents/Resources/MicroForge-dev.app/Contents/MacOS/launcher", bundle_root);
  snprintf(app_html, sizeof(app_html), "%s/Contents/Resources/MicroForge-dev.app/Contents/Resources/app/views/main/index.html", bundle_root);
  snprintf(app_gui_root, sizeof(app_gui_root), "%s/Contents/Resources/MicroForge-dev.app/Contents/Resources/app/views/main", bundle_root);
  if (access(app_executable, X_OK) || access(app_html, R_OK) ||
      chdir(project_root) || access("src/bridge-server.js", R_OK)) {
    fprintf(stderr, "MicroForge requires a complete runtime installation.\n");
    return 1;
  }
  setenv("MICROFORGE_PROJECT_ROOT", project_root, 1);
  setenv("MICROFORGE_APP_HTML", app_html, 1);
  setenv("MICROFORGE_GUI_ROOT", app_gui_root, 1);
  setenv("MICROFORGE_BRIDGE_PORT", "38731", 0);
  setenv("MICROFORGE_DISABLE_DOCUMENTS_SECRET_DISCOVERY", "1", 1);
  setenv("MICROFORGE_DISABLE_EXTERNAL_CONTEXT_FILE_CHECKS", "1", 1);
  setenv("PATH", "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin", 1);
  setenv("CLOUD_COMPLETION_ALLOW", "0", 0);
  setenv("GEMMA4_SURFACE_ENABLE_LIVE", "false", 0);
  setenv("ORNITH_ENABLE_LIVE", "false", 0);
  setenv("ORNITH_ALLOW_HEAVY", "0", 0);
  execl(app_executable, app_executable, (char *)NULL);
  perror("MicroForge Launcher failed to exec MicroForge-dev.app");
  return 1;
}
