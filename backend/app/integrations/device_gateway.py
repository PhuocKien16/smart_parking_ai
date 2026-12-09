"""Software-only device integration gateway.

During Phase 2 software development, physical hardware output is strictly disabled:
no commands are transmitted to real ESP32, servo, or LCD hardware.
"""


class SimulatedDeviceGateway:
    hardware_output_enabled: bool = False

    def build_esp32_sync_response(self) -> dict[str, object]:
        return {
            'command': 'NONE',
            'message': '',
            'hardwareOutputEnabled': self.hardware_output_enabled,
        }
