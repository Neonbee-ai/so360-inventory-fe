import React, { useMemo, useState } from 'react';
import { SettingsPageTemplate } from '@so360/design-system';
import { useShellBridge } from '@so360/shell-context';
import EligibilityPolicyTab from './eligibility/EligibilityPolicyTab';
import EvidenceTemplatesTab from './evidence/EvidenceTemplatesTab';
import IntegrationHealthTab from './eligibility/IntegrationHealthTab';

/** Vendor configuration: horizontal sub-tabs in R2 (Pulse 66b329c3). */
export default function VendorConfigurationPage() {
  const shell = useShellBridge();
  const [tab, setTab] = useState('policy');
  const can = useMemo(() => (p: string) => shell?.hasPermission?.(p) ?? false, [shell]);

  return (
    <SettingsPageTemplate
      trail={[]}
      title="Vendor configuration"
      description="How vendor eligibility is enforced and how vendor events reach other modules."
      tabs={{
        name: 'vendor-config-tabs',
        value: tab,
        onChange: setTab,
        items: [
          { id: 'policy', label: 'Eligibility policy' },
          { id: 'templates', label: 'Evidence templates' },
          { id: 'health', label: 'Integration health' },
        ],
      }}
    >
      {tab === 'health'
        ? <IntegrationHealthTab canReplay={can('vendors.admin')} />
        : tab === 'templates'
          ? <EvidenceTemplatesTab canEdit={can('vendors.admin')} />
          : <EligibilityPolicyTab canEdit={can('vendors.admin')} />}
    </SettingsPageTemplate>
  );
}
