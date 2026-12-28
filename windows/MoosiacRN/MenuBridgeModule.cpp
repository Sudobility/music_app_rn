#include "pch.h"
#include "MenuBridgeModule.h"

namespace winrt::MoosiacRN::implementation {

MenuBridgeModule *MenuBridgeModule::s_instance = nullptr;
std::atomic_bool MenuBridgeModule::s_editorShortcutsEnabled{false};

void MenuBridgeModule::Initialize(
    winrt::Microsoft::ReactNative::ReactContext const & /*context*/) noexcept {
  s_instance = this;
}

void MenuBridgeModule::Emit(std::wstring const &command) noexcept {
  if (!s_instance || !s_instance->OnMenuCommand) return;
  s_instance->OnMenuCommand(React::JSValue(React::JSValueObject{
      {"command", winrt::to_string(command)},
  }));
}

void MenuBridgeModule::setEditorShortcutsEnabled(bool enabled) noexcept {
  s_editorShortcutsEnabled = enabled;
}

void MenuBridgeModule::EmitEditorKey(
    std::string const &key, bool shift, bool alt, bool mod) noexcept {
  if (!s_editorShortcutsEnabled || !s_instance || !s_instance->OnEditorKeyDown) return;
  s_instance->OnEditorKeyDown(React::JSValue(React::JSValueObject{
      {"key", key}, {"shift", shift}, {"alt", alt}, {"mod", mod},
  }));
}

} // namespace winrt::MoosiacRN::implementation
