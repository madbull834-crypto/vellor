// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Vellfire} from "./Vellfire.sol";

/// @notice Upgrade test implementation. It demonstrates that the proxy can
/// adopt new logic without changing its address or losing existing state.
contract VellfireV2 is Vellfire {
    function version() external pure returns (uint256) {
        return 2;
    }
}
